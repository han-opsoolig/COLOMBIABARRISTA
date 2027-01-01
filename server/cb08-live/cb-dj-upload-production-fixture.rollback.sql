-- PRODUCTION release candidate ONLY after isolated staging E2E and review. No migration applied.
begin;
create schema cb_dj_prod_qa_private;
revoke all on schema cb_dj_prod_qa_private from public,anon,authenticated;
create table cb_dj_prod_qa_private.dj_upload_gateway (
 singleton boolean primary key default true check(singleton),
 secret_sha256 bytea not null check(octet_length(secret_sha256)=32)
);
alter table cb_dj_prod_qa_private.dj_upload_gateway enable row level security;
revoke all on cb_dj_prod_qa_private.dj_upload_gateway from public, anon, authenticated;
-- No secret seeded. Provision a high-entropy gateway secret separately in the
-- Worker and its digest here via a secure operator flow; never commit either.
create table cb_dj_prod_qa_private.dj_uploads (
 id uuid primary key default gen_random_uuid(),
 owner uuid not null references auth.users(id) on delete restrict,
 title text not null check(char_length(title) between 1 and 120),
 artist text not null check(char_length(artist) between 1 and 100),
 provenance text not null check(char_length(provenance) between 1 and 600),
 license_evidence text not null check(char_length(license_evidence) between 1 and 1000),
 sha256 text not null check(sha256 ~ '^[0-9a-f]{64}$'),
 format text not null check(format in ('mp3','wav')),
 size integer not null check(size between 1 and 33554432),
 status text not null default 'reserved' check(status in ('reserved','uploading','cleanup','pending_review','approved_local_playback','rejected')),
 lease uuid,
 review_evidence text check(char_length(review_evidence) between 1 and 1000),
 reviewed_by uuid references auth.users(id) on delete restrict,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(owner,sha256)
);
alter table cb_dj_prod_qa_private.dj_uploads enable row level security;
revoke all on cb_dj_prod_qa_private.dj_uploads from public, anon, authenticated;
create index dj_uploads_owner_created on cb_dj_prod_qa_private.dj_uploads(owner,created_at desc);
create function cb_dj_prod_qa_private.dj_upload_view(r cb_dj_prod_qa_private.dj_uploads) returns jsonb
language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('id',r.id,'title',r.title,'artist',r.artist,'sha256',r.sha256,'format',r.format,'size',r.size,'status',r.status)
$$;
revoke all on function cb_dj_prod_qa_private.dj_upload_view(cb_dj_prod_qa_private.dj_uploads) from public,anon,authenticated;
create function cb_dj_prod_qa_private.dj_upload_action(p_action text,p_data jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); r cb_dj_prod_qa_private.dj_uploads; n integer; sz integer;
 total_count bigint; total_size bigint; own_count bigint; own_size bigint; v jsonb; lease_id uuid;
 gateway text; admin_ok boolean; sid text; session_key uuid;
begin
 sid:=auth.jwt()->>'session_id';
 if u is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' or sid is null or sid !~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then return jsonb_build_object('ok',false,'code',403); end if;
 session_key:=sid::uuid;
 perform pg_advisory_xact_lock_shared(6632481);
 if not exists(select 1 from auth.sessions s join auth.users a on a.id=s.user_id where s.id=session_key and s.user_id=u and (s.not_after is null or s.not_after>clock_timestamp()) and a.email_confirmed_at is not null and not a.is_anonymous) then return jsonb_build_object('ok',false,'code',403); end if;
 admin_ok:=exists(select 1 from cb_chat_private.staff_admins a where a.user_id=u);
 if p_action in ('review','review_candidate') then
  if not admin_ok or auth.jwt()->>'aal' is distinct from 'aal2' or not exists(select 1 from auth.sessions s join auth.mfa_factors f on f.id=s.factor_id and f.user_id=s.user_id where s.id=session_key and s.user_id=u and s.aal::text='aal2' and f.status::text='verified') then return jsonb_build_object('ok',false,'code',403); end if;
 elsif not exists(select 1 from public.cb_radio_djs d where d.user_id=u) then return jsonb_build_object('ok',false,'code',403); end if;
 gateway:=coalesce(current_setting('request.headers',true),'{}')::jsonb->>'x-cb-dj-gateway';
 if gateway is null or gateway !~ '^[A-Za-z0-9_-]{43,128}$' or not exists(
    select 1 from cb_dj_prod_qa_private.dj_upload_gateway g where g.singleton and g.secret_sha256=sha256(convert_to(gateway,'UTF8'))) then
  return jsonb_build_object('ok',false,'code',403);
 end if;
 if p_data is null or jsonb_typeof(p_data)<>'object' or octet_length(p_data::text)>8192 then
  return jsonb_build_object('ok',false,'code',400);
 end if;
 if p_action='authorize_catalog' then return jsonb_build_object('ok',true,'value',true); end if;
 if p_action in ('list_self','approved','preview_own') then
  select coalesce(jsonb_agg(cb_dj_prod_qa_private.dj_upload_view(x)),'[]'::jsonb) into v
  from (select * from cb_dj_prod_qa_private.dj_uploads where owner=u and (p_action='list_self' or (p_action='approved' and status='approved_local_playback') or (p_action='preview_own' and status in ('pending_review','approved_local_playback'))) order by created_at desc limit 60) x;
  return jsonb_build_object('ok',true,'value',v);
 end if;
 if p_action='reserve' then
  if not (p_data ?& array['title','artist','provenance','licenseEvidence','sha256','format','size']) or
    exists(select 1 from jsonb_object_keys(p_data) k where k not in ('title','artist','provenance','licenseEvidence','sha256','format','size')) or
    coalesce(p_data->>'sha256','') !~ '^[0-9a-f]{64}$' or p_data->>'format' not in ('mp3','wav') or
    jsonb_typeof(p_data->'size')<>'number' or coalesce(p_data->>'size','') !~ '^[0-9]{1,8}$' or
    char_length(btrim(coalesce(p_data->>'title',''))) not between 1 and 120 or char_length(btrim(coalesce(p_data->>'artist',''))) not between 1 and 100 or
    char_length(btrim(coalesce(p_data->>'provenance',''))) not between 1 and 600 or char_length(btrim(coalesce(p_data->>'licenseEvidence',''))) not between 1 and 1000 then
    return jsonb_build_object('ok',false,'code',400);
  end if;
  sz:=(p_data->>'size')::integer;
  if sz not between 1 and 33554432 then return jsonb_build_object('ok',false,'code',400); end if;
  -- Serialize all reservations; pending/failed/rejected reservations still count.
  -- No quota release without a separately audited reconciliation of storage.
  perform pg_advisory_xact_lock(6632490);
  if not exists(select 1 from public.cb_radio_djs d where d.user_id=u) then return jsonb_build_object('ok',false,'code',403); end if;
  select * into r from cb_dj_prod_qa_private.dj_uploads where owner=u and sha256=p_data->>'sha256';
  if found then return jsonb_build_object('ok',true,'value',jsonb_build_object('row',cb_dj_prod_qa_private.dj_upload_view(r),'duplicate',true)); end if;
  select count(*),coalesce(sum(size),0),count(*) filter(where owner=u),coalesce(sum(size) filter(where owner=u),0)
   into total_count,total_size,own_count,own_size from cb_dj_prod_qa_private.dj_uploads;
  if total_count>=128 or total_size+sz>536870912 or own_count>=15 or own_size+sz>67108864 then return jsonb_build_object('ok',false,'code',429);end if;
  insert into cb_dj_prod_qa_private.dj_uploads(owner,title,artist,provenance,license_evidence,sha256,format,size)
   values(u,btrim(p_data->>'title'),btrim(p_data->>'artist'),btrim(p_data->>'provenance'),btrim(p_data->>'licenseEvidence'),p_data->>'sha256',p_data->>'format',sz) returning * into r;
  return jsonb_build_object('ok',true,'value',jsonb_build_object('row',cb_dj_prod_qa_private.dj_upload_view(r),'duplicate',false));
 end if;
 if coalesce(p_data->>'id','') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
  return jsonb_build_object('ok',false,'code',400);
 end if;
 if p_action in ('review','review_candidate') and not admin_ok then return jsonb_build_object('ok',false,'code',403);end if;
 select * into r from cb_dj_prod_qa_private.dj_uploads where id=(p_data->>'id')::uuid
   and (owner=u or (p_action in ('review','review_candidate') and admin_ok)) for update;
 if not found then return jsonb_build_object('ok',false,'code',404);end if;
 if p_action='claim' and r.status='reserved' then
   update cb_dj_prod_qa_private.dj_uploads set status='uploading',lease=gen_random_uuid(),updated_at=now() where id=r.id returning * into r;
   return jsonb_build_object('ok',true,'value',cb_dj_prod_qa_private.dj_upload_view(r)||jsonb_build_object('lease',r.lease,'key','dj-production/'||r.owner||'/'||r.id||'.blob'));
 end if;
 if p_action='review_candidate' and r.status='pending_review' then
  return jsonb_build_object('ok',true,'value',cb_dj_prod_qa_private.dj_upload_view(r)||jsonb_build_object('key','dj-production/'||r.owner||'/'||r.id||'.blob'));
 end if;
 if p_action='review' and r.status='pending_review' and r.owner<>u and p_data->>'decision' in ('approved_local_playback','rejected') and char_length(btrim(coalesce(p_data->>'reviewEvidence',''))) between 1 and 1000 then
  update cb_dj_prod_qa_private.dj_uploads set status=p_data->>'decision',review_evidence=btrim(p_data->>'reviewEvidence'),reviewed_by=u,updated_at=now() where id=r.id returning * into r;
  return jsonb_build_object('ok',true,'value',cb_dj_prod_qa_private.dj_upload_view(r));
 end if;
 if p_action='begin_cleanup' and (r.status<>'uploading' or r.lease::text is distinct from p_data->>'lease') then return jsonb_build_object('ok',true,'value',false);end if;
 if r.lease is not null and r.lease::text=p_data->>'lease' then
  if p_action='complete' and r.status='uploading' then
   update cb_dj_prod_qa_private.dj_uploads set status='pending_review',lease=null,updated_at=now() where id=r.id returning * into r;
   return jsonb_build_object('ok',true,'value',cb_dj_prod_qa_private.dj_upload_view(r));
  elsif p_action='begin_cleanup' and r.status='uploading' then
   update cb_dj_prod_qa_private.dj_uploads set status='cleanup',updated_at=now() where id=r.id;
   return jsonb_build_object('ok',true,'value',true);
  elsif p_action='finish_cleanup' and r.status='cleanup' then
   update cb_dj_prod_qa_private.dj_uploads set status='reserved',lease=null,updated_at=now() where id=r.id;
   return jsonb_build_object('ok',true,'value',true);
  end if;
 end if;
 return jsonb_build_object('ok',false,'code',409);
end $$;
revoke all on function cb_dj_prod_qa_private.dj_upload_action(text,jsonb) from public,anon,authenticated;
grant execute on function cb_dj_prod_qa_private.dj_upload_action(text,jsonb) to authenticated;
create function public.cb_dj_upload_action_qa(p_action text,p_data jsonb) returns jsonb
language sql security invoker set search_path='' as $$ select cb_dj_prod_qa_private.dj_upload_action(p_action,p_data) $$;
revoke all on function public.cb_dj_upload_action_qa(text,jsonb) from public,anon,authenticated;
grant execute on function public.cb_dj_upload_action_qa(text,jsonb) to authenticated;

do $qa$
declare uid uuid; sid uuid; a jsonb; r jsonb; rid text; lease text; k text:=repeat('x',48); meta jsonb;
begin
 select u.id,s.id into uid,sid from auth.sessions s join auth.users u on u.id=s.user_id join public.cb_radio_djs d on d.user_id=u.id where lower(u.email) like 'cb08-lab-%@example.invalid' and (s.not_after is null or s.not_after>now()) limit 1;
 if uid is null or sid is null then raise exception 'missing lab DJ session'; end if;
 insert into cb_dj_prod_qa_private.dj_upload_gateway(secret_sha256) values(sha256(convert_to(k,'UTF8')));
 perform set_config('request.jwt.claim.sub',uid::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',uid,'session_id',sid,'is_anonymous',false,'aal','aal1','role','authenticated')::text,true);
 perform set_config('request.headers',jsonb_build_object('x-cb-dj-gateway',k)::text,true);
 a:=public.cb_dj_upload_action_qa('authorize_catalog','{}');
 if a->>'ok' is distinct from 'true' or a->>'value' is distinct from 'true' then raise exception 'authorize catalog failed';end if;
 meta:=jsonb_build_object('title','Fixture QA','artist','CB','provenance','synthetic test record only','licenseEvidence','synthetic fixture no public emission','sha256',repeat('a',64),'format','wav','size',46);
 r:=public.cb_dj_upload_action_qa('reserve',meta);
 if r->>'ok' is distinct from 'true' or r#>>'{value,duplicate}' is distinct from 'false' then raise exception 'reserve failed';end if;
 rid:=r#>>'{value,row,id}';
 r:=public.cb_dj_upload_action_qa('claim',jsonb_build_object('id',rid));
 if r->>'ok' is distinct from 'true' or r#>>'{value,key}' is distinct from ('dj-production/'||uid||'/'||rid||'.blob') then raise exception 'claim prefix failed';end if;
 lease:=r#>>'{value,lease}';
 r:=public.cb_dj_upload_action_qa('complete',jsonb_build_object('id',rid,'lease',lease));
 if r->>'ok' is distinct from 'true' or r#>>'{value,status}' is distinct from 'pending_review' then raise exception 'complete failed';end if;
 r:=public.cb_dj_upload_action_qa('preview_own','{}');
 if jsonb_array_length(r->'value') is distinct from 1 or r#>>'{value,0,status}' is distinct from 'pending_review' then raise exception 'preview own failed';end if;
 r:=public.cb_dj_upload_action_qa('approved','{}');
 if jsonb_array_length(r->'value') is distinct from 0 then raise exception 'pending leaks approved catalogue';end if;
 r:=public.cb_dj_upload_action_qa('review',jsonb_build_object('id',rid,'decision','approved_local_playback','reviewEvidence','QA'));
 if r->>'code' is distinct from '403' then raise exception 'review without AAL2 not forbidden';end if;
 perform set_config('request.jwt.claims',jsonb_build_object('sub',uid,'session_id',gen_random_uuid(),'is_anonymous',false,'aal','aal1','role','authenticated')::text,true);
 r:=public.cb_dj_upload_action_qa('authorize_catalog','{}');
 if r->>'code' is distinct from '403' then raise exception 'revoked session not forbidden';end if;
end $qa$;
select 'PROD SQL CANDIDATE ISOLATED STAGING' as test,'8/8 PASS' as result;
rollback;

