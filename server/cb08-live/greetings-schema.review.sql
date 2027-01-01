-- Candidate only. DO NOT APPLY until standalone staging verification and approval.
-- Private tables inaccessible to anon/authenticated; narrow RPC service backend to implement after review.
begin;
create schema if not exists cb08_greeting_private;
revoke all on schema cb08_greeting_private from public,anon,authenticated;
create table cb08_greeting_private.devices(
 id uuid primary key, owner_id uuid not null references auth.users(id) on delete cascade,
 alias text not null check(alias ~ '^[A-Za-z0-9-]{4,24}$'),
 credential_sha256 text not null unique check(credential_sha256 ~ '^[a-f0-9]{64}$'),
 consent_version text not null, paired_at timestamptz not null default now(),
 credential_expires timestamptz not null, revoked_at timestamptz);
create table cb08_greeting_private.pair_challenges(
 challenge_sha256 text primary key check(challenge_sha256 ~ '^[a-f0-9]{64}$'),
 -- code is independently high-entropy, short-lived single-use, store only SHA256.
 owner_id uuid not null references auth.users(id) on delete cascade,
 expires_at timestamptz not null, attempts smallint not null default 0 check(attempts between 0 and 5),
 redeemed_at timestamptz);
create table cb08_greeting_private.queue(
 id uuid primary key, device_id uuid references cb08_greeting_private.devices(id),
 owner_id uuid not null references auth.users(id),
 source_kind text not null check(source_kind in ('listener','gadget')),
 check((source_kind='listener' and device_id is null) or (source_kind='gadget' and device_id is not null)),
 object_key text not null unique check(object_key ~ '^cb08-private/greetings/[a-f0-9-]{36}\.wav$'),
 sha256 text not null unique check(sha256 ~ '^[a-f0-9]{64}$'),
 bytes integer not null check(bytes between 8044 and 1920044 and (source_kind='listener' or bytes<=640044)),
 duration_ms integer not null check(duration_ms between 250 and 60000 and (source_kind='listener' or duration_ms<=20000)),
 state text not null check(state in ('uploading','pending','approved','assigned','claimed','played_declared','rejected','revoked','reconcile','deleting','cleared')),
 revision uuid not null default gen_random_uuid(),
 consent_version text not null check(consent_version='CB08-GREETING-1'),
 consent_at timestamptz not null, received_at timestamptz not null default now(),
 expires_at timestamptz not null,
 -- sender explicitly accepted capture, send, public broadcast after moderation.
 check(expires_at<=received_at+interval '24 hours'));
create table cb08_greeting_private.slots(
 slot smallint primary key check(slot between 1 and 5),
 greeting_id uuid unique not null references cb08_greeting_private.queue(id),
 assigned_by uuid not null references auth.users(id), assigned_at timestamptz not null default now());
create table cb08_greeting_private.claims(
 claim_id uuid primary key, greeting_id uuid not null unique references cb08_greeting_private.queue(id),
 lease_id uuid not null unique, dj_id uuid not null references auth.users(id), sid uuid not null,
 expires_at timestamptz not null, created_at timestamptz not null default now(),
 check(expires_at<=created_at+interval '75 seconds'));
create table cb08_greeting_private.audit(
 event_id bigint generated always as identity primary key, greeting_id uuid,
 actor_id uuid, action text not null check(action in ('received','preview','approve','reject','assigned','cleared','claimed','played_declared','cancelled','revoked','deleted')),
 at timestamptz not null default now());
-- Same account across sessions/devices; approved still in queue, assigned releases that one waiting slot.
create unique index one_waiting_listener on cb08_greeting_private.queue(owner_id) where source_kind='listener' and state in ('uploading','pending','approved','reconcile');
create index queue_cursor on cb08_greeting_private.queue(received_at,id);
create index audit_rate on cb08_greeting_private.audit(actor_id,at);
alter table cb08_greeting_private.devices enable row level security;
alter table cb08_greeting_private.pair_challenges enable row level security;
alter table cb08_greeting_private.queue enable row level security;
alter table cb08_greeting_private.slots enable row level security;
alter table cb08_greeting_private.claims enable row level security;
alter table cb08_greeting_private.audit enable row level security;
revoke all on all tables in schema cb08_greeting_private from public,anon,authenticated;
-- No authenticated/anon grants. Server adapter uses dedicated least-privileged internal role.
-- Reservation function called only AFTER server validates device credential + consent + WAV/hash/rate.
-- Advisory lock serializes cap checks across instances including pending/orphan writes.
create function cb08_greeting_private.reserve(
 p_id uuid,p_owner uuid,p_device uuid,p_kind text,p_hash text,p_bytes integer,p_ms integer
) returns uuid language plpgsql security invoker set search_path='' as $$
declare d cb08_greeting_private.devices; existing cb08_greeting_private.queue;
begin
 perform pg_advisory_xact_lock(820861);
 if p_kind='gadget' then
  select * into d from cb08_greeting_private.devices where id=p_device and owner_id=p_owner for share;
  if not found or d.revoked_at is not null or d.credential_expires<=now() then raise exception 'device revoked';end if;
 elsif p_kind='listener' then
  if p_device is not null or not exists(select 1 from auth.users where id=p_owner) then raise exception 'listener denied';end if;
  -- p_owner is from server-validated existing nonanonymous Supabase session, NEVER body fields.
  insert into cb_chat_private.authors(user_id) values(p_owner) on conflict(user_id) do nothing;
  select * into existing from cb08_greeting_private.queue where owner_id=p_owner and source_kind='listener' and state in ('uploading','pending','approved','reconcile');
  if found then
   if existing.sha256=p_hash and existing.state='pending' then return existing.id;end if;
   raise exception 'greeting pending';
  end if;
 else raise exception 'source denied';end if;
 select * into existing from cb08_greeting_private.queue where sha256=p_hash;
 if found then
  if existing.owner_id<>p_owner or existing.source_kind<>p_kind or existing.state<>'pending' or existing.device_id is distinct from p_device then raise exception 'duplicate content';end if;
  return existing.id;
 end if;
 if (select count(*) from cb08_greeting_private.queue)>=1000 then raise exception 'queue full';end if;
 if (select count(*) from cb08_greeting_private.queue where owner_id=p_owner and source_kind=p_kind and received_at>now()-interval '1 minute')>=3 or
    (select count(*) from cb08_greeting_private.queue where received_at>now()-interval '1 minute')>=100 then raise exception 'rate limit';end if;
 insert into cb08_greeting_private.queue(id,owner_id,device_id,source_kind,object_key,sha256,bytes,duration_ms,state,consent_version,consent_at,expires_at)
 values(p_id,p_owner,p_device,p_kind,'cb08-private/greetings/'||p_id||'.wav',p_hash,p_bytes,p_ms,'uploading','CB08-GREETING-1',now(),now()+interval '24 hours');
 return p_id;
end $$;
revoke all on function cb08_greeting_private.reserve(uuid,uuid,uuid,text,text,integer,integer) from public,anon,authenticated;
-- Assignment preserves uniqueness globally and checks revision/state atomically.
-- p_dj is server-verified current actor; before invoking, enforce cb_staff_me + live session validation.
create function cb08_greeting_private.assign_slot(p_dj uuid,p_slot smallint,p_id uuid,p_revision uuid)
returns boolean language plpgsql security invoker set search_path='' as $$
begin
 perform pg_advisory_xact_lock(820861);
 update cb08_greeting_private.queue set state='assigned',revision=gen_random_uuid()
 where id=p_id and state='approved' and revision=p_revision and expires_at>now();
 if not found then raise exception 'conflict';end if;
 insert into cb08_greeting_private.slots(slot,greeting_id,assigned_by) values(p_slot,p_id,p_dj);
 insert into cb08_greeting_private.audit(greeting_id,actor_id,action) values(p_id,p_dj,'assigned');
 return true;
end $$;
revoke all on function cb08_greeting_private.assign_slot(uuid,smallint,uuid,uuid) from public,anon,authenticated;
-- Clear/complete cancelled listener must mark cleared terminal, not approved: otherwise duplicate waiting slot.
-- Remaining RPCs must mirror fixture with explicit role/session lookup at server, compare revision,
-- claim exact lease AND approved source manifest, private audio checks, audit, and transactional clear.
-- No migration/application, service credentials, bucket creation, or public exposure here.
rollback;
