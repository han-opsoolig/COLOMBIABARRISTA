-- STAGING CANDIDATE ONLY. Supersedes greetings-schema.review.sql; never apply both.
-- No operational data inserts, no object deletion, no production execution.
begin;
create schema cb08_greeting_private;
revoke all on schema cb08_greeting_private from public,anon,authenticated;
create table cb08_greeting_private.devices(
 id uuid primary key, owner_id uuid not null references auth.users(id),alias text not null check(alias ~ '^[A-Za-z0-9-]{4,24}$'),
 credential_sha256 text not null unique check(credential_sha256 ~ '^[a-f0-9]{64}$'),consent_version text not null check(consent_version='CB08-GREETING-1'),
 paired_at timestamptz not null default now(),credential_expires timestamptz not null,revoked_at timestamptz);
create table cb08_greeting_private.pair_challenges(challenge_sha256 text primary key check(challenge_sha256 ~ '^[a-f0-9]{64}$'),
 owner_id uuid not null references auth.users(id),expires_at timestamptz not null,attempts smallint not null default 0 check(attempts between 0 and 5),redeemed_at timestamptz);
create table cb08_greeting_private.queue(
 id uuid primary key,device_id uuid references cb08_greeting_private.devices(id),owner_id uuid not null references auth.users(id),
 source_kind text not null check(source_kind in ('listener','gadget')), check((source_kind='listener' and device_id is null) or (source_kind='gadget' and device_id is not null)),
 object_key text not null unique check(object_key ~ '^cb08-private/greetings/[a-f0-9-]{36}\.wav$'),sha256 text not null unique check(sha256 ~ '^[a-f0-9]{64}$'),
 bytes integer not null check(bytes between 8044 and 1920044 and (source_kind='listener' or bytes<=640044)),
 duration_ms integer not null check(duration_ms between 250 and 60000 and (source_kind='listener' or duration_ms<=20000)),
 state text not null check(state in ('uploading','pending','approved','assigned','claimed','played_declared','rejected','revoked','reconcile','cleared')),
 storage_state text not null check(storage_state in ('reserved','present','uncertain','releasing','released')),revoked boolean not null default false,release_authorized boolean not null default false,
 storage_updated_at timestamptz not null default now(),revision uuid not null default gen_random_uuid(),consent_version text not null check(consent_version='CB08-GREETING-1'),
 consent_at timestamptz not null,received_at timestamptz not null default now(),expires_at timestamptz not null,check(expires_at<=received_at+interval '24 hours'));
create table cb08_greeting_private.slots(
 slot smallint primary key check(slot between 1 and 5),greeting_id uuid references cb08_greeting_private.queue(id),assigned_by uuid references auth.users(id),assigned_at timestamptz);
create unique index greeting_one_slot on cb08_greeting_private.slots(greeting_id) where greeting_id is not null;
create table cb08_greeting_private.claims(
 claim_id uuid primary key,greeting_id uuid not null references cb08_greeting_private.queue(id),lease_id uuid not null,dj_id uuid not null references auth.users(id),
 sid uuid not null,expires_at timestamptz not null,created_at timestamptz not null default now(),closed_at timestamptz,check(expires_at<=created_at+interval '75 seconds'));
create unique index greeting_claim_active on cb08_greeting_private.claims(greeting_id) where closed_at is null;
create unique index greeting_lease_active on cb08_greeting_private.claims(lease_id) where closed_at is null;
create table cb08_greeting_private.audit(event_id bigint generated always as identity primary key,greeting_id uuid,actor_id uuid,action text not null,
 revision uuid,at timestamptz not null default now());
create unique index one_waiting_listener on cb08_greeting_private.queue(owner_id) where source_kind='listener' and state in ('uploading','pending','approved','reconcile');
create index greeting_cursor on cb08_greeting_private.queue(received_at,id);
create index greeting_audit_rate on cb08_greeting_private.audit(actor_id,at);
alter table cb08_greeting_private.devices enable row level security;
alter table cb08_greeting_private.pair_challenges enable row level security;
alter table cb08_greeting_private.queue enable row level security;
alter table cb08_greeting_private.slots enable row level security;
alter table cb08_greeting_private.claims enable row level security;
alter table cb08_greeting_private.audit enable row level security;
revoke all on all tables in schema cb08_greeting_private from public,anon,authenticated;
revoke all on all sequences in schema cb08_greeting_private from public,anon,authenticated;

create function cb08_greeting_private.account_valid(p_uid uuid,p_sid uuid) returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from auth.sessions s join auth.users a on a.id=s.user_id where s.id=p_sid and s.user_id=p_uid and (s.not_after is null or s.not_after>now()) and not a.is_anonymous and (a.banned_until is null or a.banned_until<=now()));
$$;
create function cb08_greeting_private.listener_valid(p_uid uuid) returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from auth.users u where u.id=p_uid and not u.is_anonymous and (u.banned_until is null or u.banned_until<=now()))
 and not exists(select 1 from public.cb_radio_djs where user_id=p_uid)
 and not exists(select 1 from cb_chat_private.staff_admins where user_id=p_uid);
$$;
create function cb08_greeting_private.dj_valid(p_uid uuid,p_sid uuid) returns boolean language sql stable security invoker set search_path='' as $$
 select cb08_greeting_private.account_valid(p_uid,p_sid) and exists(select 1 from public.cb_radio_djs d where d.user_id=p_uid);
$$;
create function cb08_greeting_private.device_valid(p_device uuid) returns boolean language sql stable security invoker set search_path='' as $$
 select exists(select 1 from cb08_greeting_private.devices d join auth.users u on u.id=d.owner_id where d.id=p_device and d.revoked_at is null and d.credential_expires>now() and not u.is_anonymous and (u.banned_until is null or u.banned_until<=now()));
$$;
create function cb08_greeting_private.source_valid(q cb08_greeting_private.queue) returns boolean language sql stable security invoker set search_path='' as $$
 select not q.revoked and case when q.source_kind='listener' then cb08_greeting_private.listener_valid(q.owner_id) else cb08_greeting_private.device_valid(q.device_id) end;
$$;
-- Internal projection: aliases only; no owner IDs, secrets or private object routes.
create function cb08_greeting_private.project(q cb08_greeting_private.queue) returns jsonb language sql stable security invoker set search_path='' as $$
 select jsonb_build_object('id',q.id,'deviceLabel',case when q.source_kind='listener' then (select a.label from cb_chat_private.authors a where a.user_id=q.owner_id) else (select d.alias from cb08_greeting_private.devices d where d.id=q.device_id) end,'sourceKind',q.source_kind,'durationMs',q.duration_ms,'createdAt',q.received_at,'expiresAt',q.expires_at,'state',q.state,'revision',q.revision);
$$;
create function cb08_greeting_private.err(c integer,t text) returns jsonb language sql immutable security invoker set search_path='' as $$ select jsonb_build_object('error',t,'code',c); $$;
-- One transaction for every state change; global lock also enforces 1000 physical reservations.
-- No content or credentials ever appear in audit; claim expiry/revocation cannot be overwritten by stale writes.
create function cb08_greeting_private.expire() returns void language plpgsql security invoker set search_path='' as $$
begin
 update cb08_greeting_private.queue q set state='reconcile',storage_state='uncertain',storage_updated_at=clock_timestamp(),revision=gen_random_uuid() where q.state='uploading' and q.storage_updated_at<=now()-interval '2 minutes';
 update cb08_greeting_private.queue q set state='assigned',revision=gen_random_uuid()
 where q.state='claimed' and q.expires_at>now() and not q.revoked and exists(select 1 from cb08_greeting_private.claims c where c.greeting_id=q.id and c.closed_at is null and c.expires_at<=now());
 update cb08_greeting_private.claims c set closed_at=clock_timestamp() where c.closed_at is null and (c.expires_at<=now() or exists(select 1 from cb08_greeting_private.queue q where q.id=c.greeting_id and (q.expires_at<=now() or q.revoked)));
 update cb08_greeting_private.slots s set greeting_id=null,assigned_by=null,assigned_at=null where exists(select 1 from cb08_greeting_private.queue q where q.id=s.greeting_id and (q.expires_at<=now() or q.revoked));
 update cb08_greeting_private.queue q set state='cleared',revision=gen_random_uuid() where q.expires_at<=now() and q.state in ('pending','approved','assigned','claimed');
 -- uncertain reservations deliberately retained and counted; physical removal is separately authorised.
end $$;
create function public.cb08_greeting_rpc(p_action text,p_actor uuid,p_sid uuid,p_args jsonb default '{}'::jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare q cb08_greeting_private.queue%rowtype; d cb08_greeting_private.devices%rowtype; c cb08_greeting_private.claims%rowtype;
        v_id uuid; rev uuid; lease uuid; claim uuid; owner uuid; device uuid; kind text; slot_no smallint; n integer; h text; b integer; ms integer; result jsonb; flag boolean; t timestamptz; cursor_time timestamptz;
begin
 if coalesce(auth.jwt()->>'role','')<>'service_role' then return cb08_greeting_private.err(403,'service_required'); end if;
 if p_args is null or jsonb_typeof(p_args)<>'object' or octet_length(p_args::text)>8192 then return cb08_greeting_private.err(400,'invalid_request');end if;
 -- Serialization order matches existing staff_set_role exclusive lock 6632481, then greeting global lock.
 perform pg_advisory_xact_lock_shared(6632481);perform pg_advisory_xact_lock(820861);
 if p_action in ('listener_status','reserve_listener','revoke_listener') then
  if not cb08_greeting_private.account_valid(p_actor,p_sid) then return cb08_greeting_private.err(403,'listener_required');end if;
  if p_action='reserve_listener' and not cb08_greeting_private.listener_valid(p_actor) then return cb08_greeting_private.err(403,'listener_required');end if;
 elsif p_action in ('reserve_gadget','revoke_device') then
  if not cb08_greeting_private.device_valid(p_actor) then return cb08_greeting_private.err(403,'paired_device_required');end if;
 elsif p_action in ('list','prepare_audio','finish_preview','decide','assign','clear','claim','validate_claim','complete') then
  if not cb08_greeting_private.dj_valid(p_actor,p_sid) then return cb08_greeting_private.err(403,'dj_required');end if;
 elsif p_action not in ('storage_confirm','storage_uncertain','maintenance','prepare_release','confirm_release','uncertain_release','reconcile_storage') then return cb08_greeting_private.err(400,'invalid_action');end if;
 perform cb08_greeting_private.expire();
 if p_action='listener_status' then
  select * into q from cb08_greeting_private.queue x where x.owner_id=p_actor and x.source_kind='listener' and x.state in ('uploading','pending','approved','reconcile');
  flag:=found;
  return jsonb_build_object('status','ok','canSend',cb08_greeting_private.listener_valid(p_actor) and not flag and (select count(*) from cb08_greeting_private.queue x where x.state in ('uploading','pending','approved','assigned','claimed','reconcile'))<1000 and (select count(*) from cb08_greeting_private.queue x where x.storage_state<>'released')<1000,
      'pending',case when flag then cb08_greeting_private.project(q)-'deviceLabel'-'sourceKind'-'revision' else null end);
 end if;
 if p_action in ('reserve_listener','reserve_gadget') then
  kind:=case when p_action='reserve_listener' then 'listener' else 'gadget' end;
  if kind='gadget' then select * into d from cb08_greeting_private.devices x where x.id=p_actor;owner:=d.owner_id;device:=d.id;else owner:=p_actor;end if;
  if p_args->>'consentVersion' is distinct from 'CB08-GREETING-1' or p_args->>'recorded' is distinct from 'true' or p_args->>'send' is distinct from 'true' or p_args->>'publicBroadcast' is distinct from 'true' then return cb08_greeting_private.err(403,'explicit_consent_required');end if;
  v_id:=(p_args->>'id')::uuid;h:=p_args->>'sha256';b:=(p_args->>'bytes')::int;ms:=(p_args->>'durationMs')::int;
  if v_id is null or h is null or h!~'^[a-f0-9]{64}$' or b is null or ms is null or b<8044 or b>(case when kind='listener' then 1920044 else 640044 end) or (b-44)%2<>0 or ms<>ceil((b-44)/32.0)::int then return cb08_greeting_private.err(400,'wav_metadata');end if;
  if kind='listener' then
   select * into q from cb08_greeting_private.queue x where x.owner_id=owner and x.source_kind='listener' and x.state in ('uploading','pending','approved','reconcile');
   if found then if q.sha256=h and q.state='pending' and not q.revoked then return jsonb_build_object('id',q.id,'status','received','duplicate',true);end if;return cb08_greeting_private.err(409,'greeting_pending');end if;
  end if;
  select * into q from cb08_greeting_private.queue x where x.sha256=h;
  if found then if q.owner_id=owner and q.source_kind=kind and q.device_id is not distinct from device and q.state='pending' and not q.revoked then return jsonb_build_object('id',q.id,'status','received','duplicate',true);end if;return cb08_greeting_private.err(409,'duplicate_content');end if;
  if (select count(*) from cb08_greeting_private.queue x where x.state in ('uploading','pending','approved','assigned','claimed','reconcile'))>=1000 then return cb08_greeting_private.err(507,'queue_full');end if;
  if (select count(*) from cb08_greeting_private.queue x where x.storage_state<>'released')>=1000 then return cb08_greeting_private.err(507,'retention_capacity');end if;
  if (select count(*) from cb08_greeting_private.queue x where x.owner_id=owner and x.source_kind=kind and x.received_at>now()-interval '1 minute')>=3 or (select count(*) from cb08_greeting_private.queue x where x.received_at>now()-interval '1 minute')>=100 then return cb08_greeting_private.err(429,'rate_limit');end if;
  if kind='listener' then insert into cb_chat_private.authors(user_id) values(owner) on conflict(user_id) do nothing;end if;
  insert into cb08_greeting_private.queue(id,owner_id,device_id,source_kind,object_key,sha256,bytes,duration_ms,state,storage_state,consent_version,consent_at,expires_at)
  values(v_id,owner,device,kind,'cb08-private/greetings/'||v_id||'.wav',h,b,ms,'uploading','reserved','CB08-GREETING-1',now(),now()+interval '24 hours') returning * into q;
  return jsonb_build_object('id',q.id,'key',q.object_key,'revision',q.revision,'duplicate',false);
 end if;
 if p_action in ('storage_confirm','storage_uncertain') then
  v_id:=(p_args->>'id')::uuid;rev:=(p_args->>'revision')::uuid;
  select * into q from cb08_greeting_private.queue x where x.id=v_id and x.revision=rev and x.state in ('uploading','reconcile');
  if not found then return cb08_greeting_private.err(409,'reservation_conflict');end if;
  if p_action='storage_uncertain' then
   update cb08_greeting_private.queue x set state='reconcile',storage_state='uncertain',storage_updated_at=clock_timestamp(),revision=gen_random_uuid() where x.id=q.id and x.revision=q.revision;
   return jsonb_build_object('status','storage_unconfirmed');
  end if;
  if not cb08_greeting_private.source_valid(q) or q.expires_at<=now() or (q.source_kind='listener' and (q.owner_id is distinct from p_actor or not cb08_greeting_private.account_valid(p_actor,p_sid))) or (q.source_kind='gadget' and (q.device_id is distinct from p_actor or not cb08_greeting_private.device_valid(p_actor))) then
   update cb08_greeting_private.queue x set state='revoked',revoked=true,storage_state='present',revision=gen_random_uuid() where x.id=q.id and x.revision=q.revision;
   return cb08_greeting_private.err(409,'source_revoked');
  end if;
  update cb08_greeting_private.queue x set state='pending',storage_state='present',revision=gen_random_uuid() where x.id=q.id and x.revision=q.revision returning * into q;
  insert into cb08_greeting_private.audit(greeting_id,actor_id,action,revision) values(q.id,q.owner_id,'received',q.revision);
  return jsonb_build_object('id',q.id,'status','received','duplicate',false);
 end if;
 if p_action in ('revoke_listener','revoke_device') then
  if p_action='revoke_listener' then
   v_id:=(p_args->>'id')::uuid;select * into q from cb08_greeting_private.queue x where x.id=v_id and x.owner_id=p_actor and x.source_kind='listener' and x.state in ('pending','approved','assigned','claimed','reconcile','uploading');
   if not found then return cb08_greeting_private.err(404,'greeting_unavailable');end if;
  else update cb08_greeting_private.devices x set revoked_at=clock_timestamp() where x.id=p_actor;end if;
  result:='[]'::jsonb;for q in select * from cb08_greeting_private.queue x where ((p_action='revoke_listener' and x.id=v_id) or (p_action='revoke_device' and x.device_id=p_actor)) and x.state in ('pending','approved','assigned','claimed','reconcile','uploading') loop
   update cb08_greeting_private.claims x set closed_at=clock_timestamp() where x.greeting_id=q.id and x.closed_at is null;
   update cb08_greeting_private.slots x set greeting_id=null,assigned_by=null,assigned_at=null where x.greeting_id=q.id;
   -- Keep reservation revision on uncertain writes so the exact in-flight finalizer can account for R2.
   update cb08_greeting_private.queue x set revoked=true,release_authorized=true,state=case when x.storage_state in ('reserved','uncertain') then 'reconcile' else 'revoked' end,expires_at=least(x.expires_at,now()+interval '1 hour'),revision=case when x.storage_state in ('reserved','uncertain') then x.revision else gen_random_uuid() end where x.id=q.id returning * into q;
   if q.state='revoked' then result:=result||jsonb_build_array(jsonb_build_object('id',q.id,'revision',q.revision));end if;
   insert into cb08_greeting_private.audit(greeting_id,actor_id,action,revision) values(q.id,p_actor,'revoked',q.revision);
  end loop;return jsonb_build_object('status','revoked','_release',result);
 end if;
 if p_action='reconcile_storage' then
  v_id:=(p_args->>'id')::uuid;rev:=(p_args->>'revision')::uuid;
  select * into q from cb08_greeting_private.queue x where x.id=v_id and x.revision=rev and x.state='reconcile' and x.storage_state in ('reserved','uncertain');
  if not found then return cb08_greeting_private.err(409,'reconcile_conflict');end if;
  if p_args->>'objectState'='absent' then
   if q.storage_updated_at>now()-interval '2 minutes' then return cb08_greeting_private.err(409,'reconcile_grace');end if;
   update cb08_greeting_private.queue x set state='cleared',storage_state='released',revision=gen_random_uuid() where x.id=q.id and x.revision=q.revision;
   return jsonb_build_object('status','released');
  elsif p_args->>'objectState'='verified' then
   update cb08_greeting_private.queue x set state=case when cb08_greeting_private.source_valid(q) and q.expires_at>now() then 'pending' else 'revoked' end,storage_state='present',revision=gen_random_uuid() where x.id=q.id and x.revision=q.revision returning * into q;
   return jsonb_build_object('status',q.state,'_release',case when q.state='revoked' then jsonb_build_array(jsonb_build_object('id',q.id,'revision',q.revision)) else '[]'::jsonb end);
  end if;return cb08_greeting_private.err(400,'invalid_request');
 end if;
 if p_action in ('prepare_release','confirm_release','uncertain_release') then
  v_id:=(p_args->>'id')::uuid;rev:=(p_args->>'revision')::uuid;
  select * into q from cb08_greeting_private.queue x where x.id=v_id and x.revision=rev and x.state in ('rejected','revoked','cleared','played_declared') and x.release_authorized and not exists(select 1 from cb08_greeting_private.slots a where a.greeting_id=x.id) and not exists(select 1 from cb08_greeting_private.claims a where a.greeting_id=x.id and a.closed_at is null);
  if not found then return cb08_greeting_private.err(409,'release_conflict');end if;
  if p_action='prepare_release' then
   if q.storage_state not in ('present','uncertain','releasing') then return cb08_greeting_private.err(409,'release_conflict');end if;
   update cb08_greeting_private.queue x set storage_state='releasing',revision=gen_random_uuid() where x.id=q.id and x.revision=q.revision returning * into q;
   return jsonb_build_object('id',q.id,'key',q.object_key,'sha256',q.sha256,'revision',q.revision);
  end if;
  if q.storage_state<>'releasing' then return cb08_greeting_private.err(409,'release_conflict');end if;
  update cb08_greeting_private.queue x set storage_state=case when p_action='confirm_release' then 'released' else 'uncertain' end,revision=gen_random_uuid() where x.id=q.id and x.revision=q.revision;
  insert into cb08_greeting_private.audit(greeting_id,action,revision) values(q.id,case when p_action='confirm_release' then 'released' else 'release_uncertain' end,q.revision);
  return jsonb_build_object('status',case when p_action='confirm_release' then 'released' else 'release_uncertain' end);
 end if;
 if p_action='maintenance' then return jsonb_build_object('status','checked','retained',(select count(*) from cb08_greeting_private.queue x where x.storage_state<>'released'),'uncertain',(select count(*) from cb08_greeting_private.queue x where x.state='reconcile'),'reconcileCandidates',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'revision',p.revision,'key',p.object_key,'sha256',p.sha256,'bytes',p.bytes)) from (select x.id,x.revision,x.object_key,x.sha256,x.bytes from cb08_greeting_private.queue x where x.state='reconcile' and x.storage_state in ('reserved','uncertain') and x.storage_updated_at<=now()-interval '2 minutes' order by x.received_at limit 100)p),'[]'::jsonb),'releaseCandidates',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'revision',p.revision)) from (select x.id,x.revision from cb08_greeting_private.queue x where x.release_authorized and x.state in ('rejected','revoked','cleared','played_declared') and x.storage_state in ('present','uncertain','releasing') order by x.received_at limit 100)p),'[]'::jsonb));end if;
 if p_action='list' then
  n:=coalesce((p_args->>'limit')::int,50);if n<1 or n>50 then return cb08_greeting_private.err(400,'invalid_limit');end if;
  if coalesce(p_args->>'after','')<>'' then v_id:=(p_args->>'after')::uuid;select x.received_at into cursor_time from cb08_greeting_private.queue x where x.id=v_id and x.state in ('pending','approved','assigned','claimed') and not x.revoked and x.expires_at>now();if not found then return cb08_greeting_private.err(409,'cursor_expired');end if;end if;
  with page as (select x as row_q,x.received_at,x.id from cb08_greeting_private.queue x where x.state in ('pending','approved','assigned','claimed') and not x.revoked and x.expires_at>now() and (v_id is null or (x.received_at,x.id)>(cursor_time,v_id)) order by x.received_at,x.id limit n+1),
  numbered as (select row_q,received_at,id as row_id,row_number() over(order by received_at,id) as rn from page)
  select jsonb_build_object('items',coalesce(jsonb_agg(cb08_greeting_private.project(row_q) order by rn) filter(where rn<=n),'[]'::jsonb),'nextCursor',case when count(*)>n then (array_agg(row_id order by rn) filter(where rn=n))[1] else null end) into result from numbered;
  return result||jsonb_build_object('slots',coalesce((select jsonb_agg(jsonb_build_object('slot',s.slot)||cb08_greeting_private.project(x) order by s.slot) from cb08_greeting_private.slots s join cb08_greeting_private.queue x on x.id=s.greeting_id where x.expires_at>now() and not x.revoked),'[]'::jsonb));
 end if;
 if p_action='clear' then
  slot_no:=(p_args->>'slot')::smallint;
  if slot_no is not null and slot_no not between 1 and 5 then return cb08_greeting_private.err(400,'invalid_slot');end if;
  if exists(select 1 from cb08_greeting_private.slots s join cb08_greeting_private.queue x on x.id=s.greeting_id where (slot_no is null or s.slot=slot_no) and x.state='claimed') then return cb08_greeting_private.err(409,'claim_active');end if;
  n:=0;result:='[]'::jsonb;for q in select x.* from cb08_greeting_private.slots s join cb08_greeting_private.queue x on x.id=s.greeting_id where (slot_no is null or s.slot=slot_no) loop
   update cb08_greeting_private.slots s set greeting_id=null,assigned_by=null,assigned_at=null where s.greeting_id=q.id;
   update cb08_greeting_private.queue x set state=case when q.source_kind='listener' then 'cleared' else 'approved' end,release_authorized=(q.source_kind='listener'),revision=gen_random_uuid(),expires_at=case when q.source_kind='listener' then least(x.expires_at,now()+interval '1 hour') else x.expires_at end where x.id=q.id and x.revision=q.revision and x.state='assigned' returning * into q;
   if q.state='cleared' then result:=result||jsonb_build_array(jsonb_build_object('id',q.id,'revision',q.revision));end if;
   insert into cb08_greeting_private.audit(greeting_id,actor_id,action,revision) values(q.id,p_actor,'cleared',q.revision);n:=n+1;
  end loop;return jsonb_build_object('cleared',n,'_release',result);
 end if;
 if p_action in ('claim','complete') then
  slot_no:=(p_args->>'slot')::smallint;if slot_no is null or slot_no not between 1 and 5 then return cb08_greeting_private.err(400,'invalid_slot');end if;
  select s.greeting_id into v_id from cb08_greeting_private.slots s where s.slot=slot_no;
 else v_id:=(p_args->>'id')::uuid;end if;
 select * into q from cb08_greeting_private.queue x where x.id=v_id and x.expires_at>now() and not x.revoked and x.storage_state='present' and x.state in ('pending','approved','assigned','claimed');
 if not found then if p_action='validate_claim' then return jsonb_build_object('valid',false);end if;return cb08_greeting_private.err(404,'greeting_unavailable');end if;
 rev:=(p_args->>'revision')::uuid;
 if p_action='prepare_audio' then
  if (select count(*) from cb08_greeting_private.audit a where a.actor_id=p_actor and a.action='preview_attempt' and a.at>now()-interval '1 minute')>=60 then return cb08_greeting_private.err(429,'rate_limit');end if;
  if not cb08_greeting_private.source_valid(q) then return cb08_greeting_private.err(403,'source_revoked');end if;
  insert into cb08_greeting_private.audit(greeting_id,actor_id,action,revision) values(q.id,p_actor,'preview_attempt',q.revision);
  return jsonb_build_object('key',q.object_key,'sha256',q.sha256,'bytes',q.bytes,'revision',q.revision);
 elsif p_action='finish_preview' then
  if rev is distinct from q.revision then return cb08_greeting_private.err(409,'revision_conflict');end if;
  if not cb08_greeting_private.source_valid(q) then return cb08_greeting_private.err(403,'source_revoked');end if;
  
  insert into cb08_greeting_private.audit(greeting_id,actor_id,action,revision) values(q.id,p_actor,'preview',q.revision);return jsonb_build_object('status','ok');
 elsif p_action='decide' then
  if rev is distinct from q.revision then return cb08_greeting_private.err(409,'revision_conflict');end if;
  if p_args->>'reviewed' is distinct from 'true' or coalesce(p_args->>'decision','') not in ('approve','reject') or (p_args->>'decision'='approve' and q.state<>'pending') then return cb08_greeting_private.err(409,'invalid_decision');end if;
  if not exists(select 1 from cb08_greeting_private.audit a where a.greeting_id=q.id and a.actor_id=p_actor and a.action='preview' and a.revision=q.revision) then return cb08_greeting_private.err(409,'private_preview_required');end if;
  if p_args->>'decision'='approve' and not cb08_greeting_private.source_valid(q) then return cb08_greeting_private.err(403,'source_revoked');end if;
  if p_args->>'decision'='reject' then update cb08_greeting_private.claims x set closed_at=clock_timestamp() where x.greeting_id=q.id and x.closed_at is null;update cb08_greeting_private.slots x set greeting_id=null,assigned_by=null,assigned_at=null where x.greeting_id=q.id;end if;
  update cb08_greeting_private.queue x set state=case when p_args->>'decision'='approve' then 'approved' else 'rejected' end,release_authorized=(p_args->>'decision'='reject'),revision=gen_random_uuid(),expires_at=case when p_args->>'decision'='reject' then least(x.expires_at,now()+interval '1 hour') else x.expires_at end where x.id=q.id and x.revision=q.revision returning * into q;
  insert into cb08_greeting_private.audit(greeting_id,actor_id,action,revision) values(q.id,p_actor,p_args->>'decision',q.revision);return cb08_greeting_private.project(q)||jsonb_build_object('_release',case when q.state='rejected' then jsonb_build_array(jsonb_build_object('id',q.id,'revision',q.revision)) else '[]'::jsonb end);
 elsif p_action='assign' then
  slot_no:=(p_args->>'slot')::smallint;
  if slot_no is null or slot_no not between 1 and 5 or q.state<>'approved' or (rev is not null and q.revision<>rev) or exists(select 1 from cb08_greeting_private.slots s where (s.slot=slot_no and s.greeting_id is not null) or s.greeting_id=q.id) or not cb08_greeting_private.source_valid(q) then return cb08_greeting_private.err(409,'slot_conflict');end if;
  update cb08_greeting_private.queue x set state='assigned',revision=gen_random_uuid() where x.id=q.id and x.revision=q.revision and x.state='approved' returning * into q;
  insert into cb08_greeting_private.slots(slot,greeting_id,assigned_by,assigned_at) values(slot_no,q.id,p_actor,clock_timestamp()) on conflict(slot) do update set greeting_id=excluded.greeting_id,assigned_by=excluded.assigned_by,assigned_at=excluded.assigned_at;
  insert into cb08_greeting_private.audit(greeting_id,actor_id,action,revision) values(q.id,p_actor,'assigned',q.revision);return jsonb_build_object('slot',slot_no)||cb08_greeting_private.project(q);
 elsif p_action='claim' then
  lease:=(p_args->>'leaseId')::uuid;if lease is null or p_args->>'leaseVerified' is distinct from 'true' or q.state<>'assigned' or not cb08_greeting_private.source_valid(q) then return cb08_greeting_private.err(403,'current_live_owner_required');end if;
  if exists(select 1 from cb08_greeting_private.claims x where x.closed_at is null and (x.lease_id=lease or x.greeting_id=q.id)) then return cb08_greeting_private.err(409,'claim_active');end if;
  claim:=gen_random_uuid();t:=least(q.expires_at,now()+make_interval(secs=>least(75,(q.duration_ms+8000)/1000.0)));
  insert into cb08_greeting_private.claims(claim_id,greeting_id,lease_id,dj_id,sid,expires_at) values(claim,q.id,lease,p_actor,p_sid,t);
  update cb08_greeting_private.queue x set state='claimed',revision=gen_random_uuid() where x.id=q.id and x.revision=q.revision returning * into q;
  insert into cb08_greeting_private.audit(greeting_id,actor_id,action,revision) values(q.id,p_actor,'claimed',q.revision);
  return jsonb_build_object('claimId',claim,'sourceId',q.id,'expiresAt',t,'audioUrl','/api/dj/greetings/'||q.id||'/audio');
 elsif p_action='validate_claim' then
  lease:=(p_args->>'leaseId')::uuid;claim:=(p_args->>'claimId')::uuid;
  return jsonb_build_object('valid',q.state='claimed' and cb08_greeting_private.source_valid(q) and exists(select 1 from cb08_greeting_private.claims x where x.claim_id=claim and x.greeting_id=q.id and x.lease_id=lease and x.dj_id=p_actor and x.sid=p_sid and x.closed_at is null and x.expires_at>now()));
 elsif p_action='complete' then
  claim:=(p_args->>'claimId')::uuid;select * into c from cb08_greeting_private.claims x where x.claim_id=claim and x.greeting_id=q.id and x.dj_id=p_actor and x.sid=p_sid and x.closed_at is null and x.expires_at>now();
  if not found or q.state<>'claimed' or coalesce(p_args->>'outcome','') not in ('played','cancelled') then return cb08_greeting_private.err(409,'claim_conflict');end if;
  update cb08_greeting_private.claims x set closed_at=clock_timestamp() where x.claim_id=c.claim_id;
  update cb08_greeting_private.slots x set greeting_id=null,assigned_by=null,assigned_at=null where x.greeting_id=q.id;
  update cb08_greeting_private.queue x set state=case when p_args->>'outcome'='played' then 'played_declared' when q.source_kind='listener' then 'cleared' else 'approved' end,release_authorized=(p_args->>'outcome'='played' or q.source_kind='listener'),revision=gen_random_uuid(),expires_at=case when p_args->>'outcome'='played' or q.source_kind='listener' then least(x.expires_at,now()+interval '1 hour') else x.expires_at end where x.id=q.id and x.revision=q.revision returning * into q;
  insert into cb08_greeting_private.audit(greeting_id,actor_id,action,revision) values(q.id,p_actor,case when p_args->>'outcome'='played' then 'played_declared' else 'cancelled' end,q.revision);
  return jsonb_build_object('status',case when p_args->>'outcome'='played' then 'played_declared' else 'cancelled' end,'airProof',false,'_release',case when q.state in ('played_declared','cleared') then jsonb_build_array(jsonb_build_object('id',q.id,'revision',q.revision)) else '[]'::jsonb end);
 end if;
 return cb08_greeting_private.err(400,'invalid_action');
exception when invalid_text_representation or numeric_value_out_of_range or check_violation or not_null_violation then return cb08_greeting_private.err(400,'invalid_request');
 when unique_violation then return cb08_greeting_private.err(409,'revision_conflict');
end $$;
revoke execute on all functions in schema cb08_greeting_private from public,anon,authenticated;
revoke execute on function public.cb08_greeting_rpc(text,uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.cb08_greeting_rpc(text,uuid,uuid,jsonb) to service_role;
commit;
-- No gate changes here. No R2 deletion, no key exposure to browser. Pairing requires separate approved device ceremony.

