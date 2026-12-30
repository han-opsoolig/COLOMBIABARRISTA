-- Staging candidate: bounded reusable ephemeral control slots. Apply only after review in separate Supabase project.
-- Fresh installation only; not a retrofit over original D6 schema. No table/row truncation, dropping or physical purging.
-- Existing cb_live_private.broadcast_grants (D4) and public.cb_radio_djs required.
-- Provision unique staging Vault secret cb_radio_call_rpc_staging out of band.
begin;
create schema if not exists cb_call_private;
revoke all on schema cb_call_private from public,anon,authenticated;
create table cb_call_private.station(
 station text primary key check(station ~ '^[a-z0-9_-]{6,60}$'),
 call_id uuid, listener_uid uuid, listener_sid uuid,dj_uid uuid,dj_sid uuid,lease_id uuid,
 status text check(status in ('requested','accepted','connected','ended')),
 rev bigint not null default 0, expires_at timestamptz, listener_seen timestamptz,dj_seen timestamptz,
 listener_connected boolean not null default false,dj_connected boolean not null default false,
 last_request_uid uuid,last_request_at timestamptz,next_seq int not null default 0
);
create table cb_call_private.signal(
 station text not null references cb_call_private.station(station), call_id uuid,
 seq int not null check(seq between 1 and 128), role text check(role in ('listener','dj')),
 kind text check(kind in ('offer','answer','ice')), payload jsonb,
 digest text, primary key(station,seq), unique(station,call_id,role,digest),
 check((call_id is null and role is null and kind is null and payload is null and digest is null)
       or (call_id is not null and role is not null and kind is not null and payload is not null and digest is not null))
);
create table cb_call_private.nonce(
 station text not null references cb_call_private.station(station),
 slot int not null check(slot between 1 and 2048), nonce uuid, expires_at timestamptz,
 primary key(station,slot), unique(station,nonce),
 check((nonce is null)=(expires_at is null))
);
create table cb_call_private.request_limit(
 station text not null references cb_call_private.station(station),
 slot int not null check(slot between 1 and 1024),uid uuid,expires_at timestamptz,
 primary key(station,slot),unique(station,uid),check((uid is null)=(expires_at is null)));
alter table cb_call_private.request_limit enable row level security;
alter table cb_call_private.station enable row level security;
alter table cb_call_private.signal enable row level security;
alter table cb_call_private.nonce enable row level security;
revoke all on all tables in schema cb_call_private from public,anon,authenticated;
create function cb_call_private.session_valid(u uuid,sid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.sessions s join auth.users a on a.id=s.user_id where s.id=sid and s.user_id=u and (s.not_after is null or s.not_after>now()) and not a.is_anonymous and (a.banned_until is null or a.banned_until<=now()))
$$;
create function cb_call_private.dj_valid(u uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.cb_radio_djs d where d.user_id=u) and exists(select 1 from cb_live_private.broadcast_grants g where g.dj_id=u and g.revoked_at is null and g.approved_until>now() and g.allow_microphone is true)
$$;
revoke all on function cb_call_private.session_valid(uuid,uuid), cb_call_private.dj_valid(uuid) from public,anon,authenticated;
create function public.cb_call_authority(p_station text,p_ts bigint,p_nonce uuid,p_payload text,p_sig text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); sid uuid; now_t timestamptz:=clock_timestamp(); p jsonb;
 secret text; canonical text; expected text; s cb_call_private.station%rowtype; r text; op text;
 payload jsonb; ci uuid; nrev bigint; nxt text; dg text; sq int; result jsonb; sigs jsonb:='[]'::jsonb;
 lease jsonb; lid uuid; du uuid; ds uuid; active_live boolean:=false; code int:=200; free_slot int;
begin
 if u is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' or (auth.jwt()->>'session_id') is null then raise exception 'not_authorized' using errcode='28000';end if;
 sid:=(auth.jwt()->>'session_id')::uuid;
 -- Only deployment-pinned staging station, no wildcard. Pluto must substitute exact staging shortcode in reviewed migration.
 if p_station is distinct from 'cb08-preview-synthetic' or p_ts is null or p_nonce is null or p_payload is null or p_sig is null or abs(extract(epoch from now_t)*1000-p_ts)>10000 or length(p_payload)>25000 or p_sig !~ '^[0-9a-f]{64}$' or not cb_call_private.session_valid(u,sid) then raise exception 'not_authorized' using errcode='28000';end if;
 select decrypted_secret into secret from vault.decrypted_secrets where name='cb_radio_call_rpc_staging' limit 1;
 if secret is null or length(secret)<43 then raise exception 'call_unavailable';end if;
 canonical:=concat_ws(E'\n','cb-call-rpc-v1','staging',p_station,p_ts::text,p_nonce::text,u::text,sid::text,p_payload);
 expected:=encode(extensions.hmac(convert_to(canonical,'UTF8'),convert_to(secret,'UTF8'),'sha256'),'hex');
 if expected<>p_sig then raise exception 'not_authorized' using errcode='28000';end if;
 p:=p_payload::jsonb; if jsonb_typeof(p) is distinct from 'object' then return jsonb_build_object('code',400,'status','invalid_body','call',null);end if; op:=p->>'op'; payload:=coalesce(p->'body','{}'::jsonb); lease:=p->'lease'; ci:=nullif(p->>'id','')::uuid;
 -- One DB transaction + station row lock across all Worker/bridge instances.
 insert into cb_call_private.station(station) values(p_station) on conflict do nothing;
 select * into s from cb_call_private.station where station=p_station for update;
 -- Bounded reusable nonce slots; expiration logically nulls only this station's ephemeral data.
 update cb_call_private.nonce set nonce=null,expires_at=null where station=p_station and expires_at<now_t;
 if exists(select 1 from cb_call_private.nonce n where n.station=p_station and n.nonce=p_nonce) then
   return jsonb_build_object('code',409,'status','proxy_replay','call',null);
 end if;
 select g.i into free_slot from generate_series(1,2048) g(i)
 left join cb_call_private.nonce n on n.station=p_station and n.slot=g.i
 where n.nonce is null order by g.i limit 1;
 if free_slot is null then return jsonb_build_object('code',429,'status','request_rate','call',null);end if;
 insert into cb_call_private.nonce(station,slot,nonce,expires_at) values(p_station,free_slot,p_nonce,now_t+interval '20 seconds')
 on conflict(station,slot) do update set nonce=excluded.nonce,expires_at=excluded.expires_at;
 if lease is not null and jsonb_typeof(lease)='object' and lease->>'mode'='live' and lease->>'microphone'='true' then
   lid:=(lease->>'leaseId')::uuid;du:=(lease->>'uid')::uuid;ds:=(lease->>'sid')::uuid;
   active_live:=lid is not null and cb_call_private.session_valid(du,ds) and cb_call_private.dj_valid(du);
 end if;
 if s.call_id is not null and s.status<>'ended' and
  (s.expires_at<=now_t or not active_live or s.lease_id is distinct from lid or s.dj_uid is distinct from du or s.dj_sid is distinct from ds
   or not cb_call_private.session_valid(s.listener_uid,s.listener_sid) or not cb_call_private.session_valid(s.dj_uid,s.dj_sid) or not cb_call_private.dj_valid(s.dj_uid)
   or (s.status in ('accepted','connected') and (s.listener_seen<now_t-interval '12 seconds' or s.dj_seen<now_t-interval '12 seconds'))) then
  update cb_call_private.signal set call_id=null,role=null,kind=null,payload=null,digest=null where station=p_station and call_id is not null;
  update cb_call_private.station set status='ended',rev=rev+1,expires_at=now_t+interval '30 seconds',listener_connected=false,dj_connected=false where station=p_station returning * into s;
 end if;
 if s.status='ended' and s.expires_at<=now_t then
  update cb_call_private.station set call_id=null,listener_uid=null,listener_sid=null,dj_uid=null,dj_sid=null,lease_id=null,status=null,expires_at=null,listener_seen=null,dj_seen=null where station=p_station returning * into s;
 end if;
 r:=case when (u,sid)=(s.listener_uid,s.listener_sid) then 'listener' when (u,sid)=(s.dj_uid,s.dj_sid) then 'dj' else null end;
 if op='request' then
  if payload->>'consentVersion' is distinct from 'CB08-CALL-1' or payload->'consentBroadcast' is distinct from 'true'::jsonb then return jsonb_build_object('code',400,'status','consent_required','call',null);end if;
  if not active_live or u=du then return jsonb_build_object('code',409,'status','dj_unavailable','call',null);end if;
  if s.call_id is not null and s.status<>'ended' then
   if r='listener' and s.status='requested' then null; else return jsonb_build_object('code',409,'status','station_busy','call',null);end if;
  else
   update cb_call_private.request_limit set uid=null,expires_at=null where station=p_station and expires_at<now_t;
   if exists(select 1 from cb_call_private.request_limit q where q.station=p_station and q.uid=u) then return jsonb_build_object('code',429,'status','request_rate','call',null);end if;
   select g.i into free_slot from generate_series(1,1024) g(i)
   left join cb_call_private.request_limit q on q.station=p_station and q.slot=g.i
   where q.uid is null order by g.i limit 1;
   if free_slot is null then return jsonb_build_object('code',429,'status','request_rate','call',null);end if;
   insert into cb_call_private.request_limit(station,slot,uid,expires_at) values(p_station,free_slot,u,now_t+interval '60 seconds')
   on conflict(station,slot) do update set uid=excluded.uid,expires_at=excluded.expires_at;
   update cb_call_private.signal set call_id=null,role=null,kind=null,payload=null,digest=null where station=p_station and call_id is not null;
   update cb_call_private.station set call_id=gen_random_uuid(),listener_uid=u,listener_sid=sid,dj_uid=du,dj_sid=ds,lease_id=lid,status='requested',rev=rev+1,expires_at=now_t+interval '30 seconds',listener_seen=now_t,dj_seen=now_t,listener_connected=false,dj_connected=false,last_request_uid=null,last_request_at=null,next_seq=0 where station=p_station returning * into s;
   r:='listener';code:=201;
  end if;
 elsif op='status' then null;
 elsif op='claim' then
  return jsonb_build_object('code',200,'allowed',coalesce(r='dj' and s.call_id=ci and s.status='connected' and s.lease_id=lid and active_live,false));
 elsif ci is null or ci is distinct from s.call_id or r is null then return jsonb_build_object('code',404,'status','not_found','call',null);
 elsif op='decision' then
  nrev:=(payload->>'revision')::bigint;
  if r<>'dj' or nrev is distinct from s.rev or (payload->>'leaseId')::uuid is distinct from s.lease_id or s.status<>'requested' or payload->>'decision' is null or payload->>'decision' not in ('accept','reject') then return jsonb_build_object('code',409,'status','decision_conflict','call',null);end if;
  nxt:=case when payload->>'decision'='accept' then 'accepted' else 'ended' end;
  if nxt='ended' then update cb_call_private.signal set call_id=null,role=null,kind=null,payload=null,digest=null where station=p_station and call_id is not null;end if;
  update cb_call_private.station set status=nxt,rev=rev+1,expires_at=now_t+case when nxt='accepted' then interval '10 minutes' else interval '30 seconds' end,listener_seen=now_t,dj_seen=now_t where station=p_station returning * into s;
 elsif op='end' then
  if s.status<>'ended' then
   if (payload->>'revision')::bigint is distinct from s.rev then return jsonb_build_object('code',409,'status','revision_conflict','call',null);end if;
   update cb_call_private.signal set call_id=null,role=null,kind=null,payload=null,digest=null where station=p_station and call_id is not null;
   update cb_call_private.station set status='ended',rev=rev+1,expires_at=now_t+interval '30 seconds',listener_connected=false,dj_connected=false where station=p_station returning * into s;
  end if;
 elsif s.status not in ('accepted','connected') then return jsonb_build_object('code',409,'status','call_not_accepted','call',null);
 elsif op='heartbeat' then
  if jsonb_typeof(payload->'iceConnected') is distinct from 'boolean' then return jsonb_build_object('code',400,'status','heartbeat_invalid','call',null);end if;
  if r='listener' then update cb_call_private.station set listener_seen=now_t,listener_connected=(payload->>'iceConnected')::boolean where station=p_station returning * into s;
  else update cb_call_private.station set dj_seen=now_t,dj_connected=(payload->>'iceConnected')::boolean where station=p_station returning * into s;end if;
  nxt:=case when s.listener_connected and s.dj_connected then 'connected' else 'accepted' end;
  if nxt<>s.status then update cb_call_private.station set status=nxt,rev=rev+1 where station=p_station returning * into s;end if;
 elsif op='signal' then
  -- Bridge validates relay-only structured payload before signing. DB enforces bound and ordering independently.
  if p->'relayValidated' is distinct from 'true'::jsonb or payload->>'type' is null or payload->>'type' not in ('offer','answer','ice') or length(payload::text)>20000 then return jsonb_build_object('code',400,'status','signal_invalid','call',null);end if;
  dg:=encode(extensions.digest(convert_to(payload::text,'UTF8'),'sha256'),'hex');
  if exists(select 1 from cb_call_private.signal where station=p_station and call_id=ci and role=r and digest=dg) then null;
  else
   if s.next_seq>=128 then return jsonb_build_object('code',429,'status','signal_limit','call',null);end if;
   if payload->>'type'='offer' and (r<>'listener' or exists(select 1 from cb_call_private.signal where station=p_station and call_id=ci and kind='offer')) or payload->>'type'='answer' and (r<>'dj' or not exists(select 1 from cb_call_private.signal where station=p_station and call_id=ci and kind='offer') or exists(select 1 from cb_call_private.signal where station=p_station and call_id=ci and kind='answer')) then return jsonb_build_object('code',409,'status','signal_order','call',null);end if;
   sq:=s.next_seq+1;
   insert into cb_call_private.signal(station,call_id,seq,role,kind,payload,digest) values(p_station,ci,sq,r,payload->>'type',payload->'payload',dg)
   on conflict(station,seq) do update set call_id=excluded.call_id,role=excluded.role,kind=excluded.kind,payload=excluded.payload,digest=excluded.digest
   where cb_call_private.signal.call_id is null;
   if not found then return jsonb_build_object('code',409,'status','signal_slot_conflict','call',null);end if;
   update cb_call_private.station set next_seq=sq where station=p_station returning * into s;
  end if;
 elsif op='signals' then
  sq:=(p->>'after')::int;if sq is null or sq not between 0 and 128 then return jsonb_build_object('code',400,'status','cursor_invalid','call',null);end if;
  select coalesce(jsonb_agg(jsonb_build_object('seq',q.seq,'type',q.kind,'payload',q.payload) order by q.seq),'[]'::jsonb) into sigs from (select sg.seq,sg.kind,sg.payload from cb_call_private.signal sg where sg.station=p_station and sg.call_id=ci and sg.role<>r and sg.seq>sq order by sg.seq limit 16) q;
 else return jsonb_build_object('code',405,'status','method_not_allowed','call',null);
 end if;
 result:=case when r is not null and s.call_id is not null then jsonb_build_object('id',s.call_id,'revision',s.rev,'status',s.status,'role',r,'expiresAt',floor(extract(epoch from s.expires_at)*1000)::bigint) else null end;
 return jsonb_build_object('code',code,'status','ok','call',result,'signals',sigs);
end;
$$;
revoke all on function public.cb_call_authority(text,bigint,uuid,text,text) from public,anon,authenticated;
grant execute on function public.cb_call_authority(text,bigint,uuid,text,text) to authenticated;
-- Schedule this existing pg_cron job only in staging after confirming availability/quota.
-- Stale signaling must not remain if neither peer polls. No caller identifiers after terminal retention window.
create function cb_call_private.cleanup() returns void language plpgsql security definer set search_path='' as $$
declare s cb_call_private.station%rowtype; t timestamptz:=clock_timestamp();
begin
 for s in select * from cb_call_private.station for update skip locked loop
  if s.call_id is not null and (s.expires_at<t or (s.status in ('accepted','connected') and (s.listener_seen<t-interval '12 seconds' or s.dj_seen<t-interval '12 seconds'))) then
   update cb_call_private.signal set call_id=null,role=null,kind=null,payload=null,digest=null where station=s.station and call_id is not null;
   update cb_call_private.station set call_id=null,listener_uid=null,listener_sid=null,dj_uid=null,dj_sid=null,lease_id=null,status=null,expires_at=null,listener_seen=null,dj_seen=null,listener_connected=false,dj_connected=false,last_request_uid=null,last_request_at=null where station=s.station;
  end if;
 end loop;
 update cb_call_private.nonce set nonce=null,expires_at=null where expires_at<t;
 update cb_call_private.request_limit set uid=null,expires_at=null where expires_at<t;
end;$$;
revoke all on function cb_call_private.cleanup() from public,anon,authenticated;
commit;
-- VERIFY first. Separate authorized staging action only:
-- select cron.schedule('cb-call-staging-cleanup','* * * * *','select cb_call_private.cleanup()');

