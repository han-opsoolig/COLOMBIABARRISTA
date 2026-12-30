-- STAGING REVIEW ONLY. NOT a production migration. Generate migration via integrator, run tests/advisors first.
-- No grants/data inserted by this script. No change to existing cb_radio_djs or playlists.
begin;
create schema if not exists cb_live_private;
revoke all on schema cb_live_private from public, anon, authenticated;
create table cb_live_private.broadcast_sources(
  source_id text primary key check(source_id ~ '^[A-Za-z0-9_-]{8,50}$'),
  media_sha256 text not null check(media_sha256 ~ '^[a-f0-9]{64}$'),
  evidence_reference text not null check(length(evidence_reference) between 8 and 1000),
  reviewed_by uuid not null references auth.users(id),
  approved_until timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create table cb_live_private.broadcast_grants(
  dj_id uuid primary key references auth.users(id),
  approval_revision text not null check(approval_revision ~ '^[A-Za-z0-9_-]{8,80}$'),
  source_ids text[] not null default '{}' check(cardinality(source_ids)<=200),
  allow_microphone boolean not null default false,
  approved_by uuid not null references auth.users(id),
  scope_reference text not null check(length(scope_reference) between 8 and 1000),
  approved_until timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
alter table cb_live_private.broadcast_sources enable row level security;
alter table cb_live_private.broadcast_grants enable row level security;
revoke all on all tables in schema cb_live_private from public, anon, authenticated;
-- This private definer reads auth.sessions + authoritative DJ membership with explicit verified identity.
-- No arbitrary user argument, no dynamic SQL, fixed empty search_path, no write methods.
create function cb_live_private.current_grant() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); sid_text text:=auth.jwt()->>'session_id'; sid uuid; valid boolean:=false;
 role_dj boolean:=false; gr cb_live_private.broadcast_grants%rowtype; ids text[];
begin
 if u is null or sid_text is null or sid_text !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' or coalesce((auth.jwt()->>'is_anonymous'),'false')='true' then
   raise exception 'auth_required' using errcode='28000';
 end if;
 sid:=sid_text::uuid;
 select exists(select 1 from auth.sessions s join auth.users a on a.id=s.user_id where s.id=sid and s.user_id=u and (s.not_after is null or s.not_after>now()) and a.email_confirmed_at is not null and not a.is_anonymous and (a.banned_until is null or a.banned_until<=now())) into valid;
 if valid then
   select exists(select 1 from public.cb_radio_djs d where d.user_id=u) into role_dj;
 end if;
 if not valid or not role_dj then
   return jsonb_build_object('uid',u,'sid',sid,'session_valid',valid,'is_dj',role_dj,'grant',null);
 end if;
 select * into gr from cb_live_private.broadcast_grants g where g.dj_id=u and g.revoked_at is null and g.approved_until>now();
 if not found then
   return jsonb_build_object('uid',u,'sid',sid,'session_valid',true,'is_dj',true,'grant',null);
 end if;
 select coalesce(array_agg(s.source_id order by s.source_id),'{}'::text[]) into ids
   from cb_live_private.broadcast_sources s
   where s.source_id=any(gr.source_ids) and s.revoked_at is null and s.approved_until>now();
 if cardinality(ids)=0 and not gr.allow_microphone then
   return jsonb_build_object('uid',u,'sid',sid,'session_valid',true,'is_dj',true,'grant',null);
 end if;
 return jsonb_build_object('uid',u,'sid',sid,'session_valid',true,'is_dj',true,
   'grant',jsonb_build_object('sourceIds',to_jsonb(ids),'approvalRevision',gr.approval_revision,'microphone',gr.allow_microphone));
end $$;
revoke all on function cb_live_private.current_grant() from public,anon,authenticated;
grant usage on schema cb_live_private to authenticated;
grant execute on function cb_live_private.current_grant() to authenticated;
create function public.cb_dj_live_grant() returns jsonb language sql stable security invoker set search_path='' as $$
 select cb_live_private.current_grant()
$$;
revoke all on function public.cb_dj_live_grant() from public,anon,authenticated;
grant execute on function public.cb_dj_live_grant() to authenticated;
commit;
-- Apply NO default approvals. Admin automation must write provenance/rights/territory/validity references with
-- new revision on any grant change, and verify cb_radio_djs assignment. Removing DJ membership,
-- revoking a global source or the grant, or ending auth.sessions removes eligibility on next chunk.
