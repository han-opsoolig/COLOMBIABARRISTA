-- CB08 step 4. Review-only additive migration; no production activation, no data or rights auto-approval.
-- The Drive file IDs never belong in the repo or the public catalogue. Load metadata privately at deployment.
-- Requires the existing DJ-upload gateway and authoritative staff/session checks.
begin;
-- PR62 delta: staging only; review transaction, no persistent writes.
-- Prerequisite: approved Drive backend secret and explicitly mapped source owner DJ.
-- Keeps original function OID and grants (CREATE OR REPLACE), does not bypass guards.
do $migration$ declare def text; marker constant text := $marker$ admin_ok:=exists(select 1 from cb_chat_private.staff_admins a where a.user_id=u);$marker$; insertion constant text := $branch$ -- CB08 Drive catalogue authorization: all existing gateway checks precede this branch.
 if p_action='authorize_catalog' then
  if p_data <> '{}'::jsonb then return jsonb_build_object('ok',false,'code',400);end if;
  -- JWT validity alone does not prove the session has not been revoked.
  if coalesce(auth.jwt()->>'session_id','') !~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}
 end if;
 then
   return jsonb_build_object('ok',false,'code',403);
  end if;
  if not exists(select 1 from auth.sessions s join auth.users a on a.id=s.user_id
     where s.id=(auth.jwt()->>'session_id')::uuid and s.user_id=u
       and (s.not_after is null or s.not_after>clock_timestamp())
       and a.email_confirmed_at is not null and not a.is_anonymous) then
   return jsonb_build_object('ok',false,'code',403);
  end if;
  return jsonb_build_object('ok',true,'value',true);
 end if;
$branch$;
begin
 def:=pg_get_functiondef('cb_chat_private.dj_upload_action(text,jsonb)'::regprocedure);
 if md5(def)<>'a786ea3a6fcecb1c2380bf04fe73bf08' or position(marker in def)=0 or position('authorize_catalog' in def)>0 then
  raise exception 'gateway definition changed: inspect new source; not applying';
 end if;
 execute replace(def, marker, insertion||marker);
 if md5(pg_get_functiondef('cb_chat_private.dj_upload_action(text,jsonb)'::regprocedure))<>'7f32485f19718e0598a4553915b83abe' then raise exception 'unexpected gateway definition'; end if;
end $migration$;

do $$begin
  if to_regprocedure('cb_chat_private.dj_upload_action(text,jsonb)') is null then
    raise exception 'existing DJ gateway required';
  end if;
end $$;
create schema cb_drive_private;
revoke all on schema cb_drive_private from public, anon, authenticated;
create table cb_drive_private.master_catalog (
  source_sha256 text primary key check(source_sha256 ~ '^[a-f0-9]{64}$'),
  drive_file_id text not null unique check(drive_file_id ~ '^[A-Za-z0-9_-]{8,200}$'),
  source_size bigint not null check(source_size between 1 and 33554432),
  legacy_derivative_sha256 text unique check(legacy_derivative_sha256 ~ '^[a-f0-9]{64}$'),
  format text not null check(format in ('auto','mp3','aac','m4a','wav','ogg','flac')),
  title text not null check(length(btrim(title)) between 1 and 120),
  artist text not null check(length(artist) <= 100),
  owner_uid uuid not null references auth.users(id),
  shared_with_dj boolean not null default false,
  allow_local_playback boolean not null default false,
  allow_autodj boolean not null default false,
  status text not null default 'pending_review' check(status in ('pending_review','approved_local_playback','approved_broadcast','revoked','rejected')),
  composition_ok boolean not null default false,
  recording_ok boolean not null default false,
  internet_radio_colombia_ok boolean not null default false,
  rights_evidence_ref text check(length(rights_evidence_ref) between 8 and 300),
  rights_source_sha256 text check(rights_source_sha256 ~ '^[a-f0-9]{64}$'),
  rights_valid_until timestamptz,
  reviewed_by uuid references auth.users(id),
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Ownership of the Drive file, or permission to preview privately, is not a broadcast right.
  check (not allow_autodj or status='approved_broadcast'),
  check (status <> 'approved_broadcast' or (format <> 'auto' and composition_ok and recording_ok and internet_radio_colombia_ok and rights_evidence_ref is not null and rights_source_sha256 is not null and rights_source_sha256=source_sha256 and rights_valid_until is not null and reviewed_by is not null and reviewed_by<>owner_uid and revoked_at is null)),
  check (status <> 'approved_local_playback' or (format <> 'auto' and reviewed_by is not null and reviewed_by<>owner_uid)),
  check (not shared_with_dj or status in ('approved_local_playback','approved_broadcast'))
);
alter table cb_drive_private.master_catalog enable row level security;
revoke all on cb_drive_private.master_catalog from public,anon,authenticated;
-- Worker-only authenticated RPC: existing authorize_catalog checks real session, definitive DJ membership,
-- and the server gateway secret in request.headers. The client only receives the provider's publicDriveTrack.
create function cb_drive_private.editorial_rows() returns jsonb
language plpgsql security definer set search_path='' as $$
declare
  u uuid:=auth.uid(); authz jsonb;
begin
  authz:=cb_chat_private.dj_upload_action('authorize_catalog','{}'::jsonb);
  if u is null or (authz->>'ok')::boolean is distinct from true or authz->'value' is distinct from 'true'::jsonb then
    raise exception 'dj_gateway_required' using errcode='42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'fileId',m.drive_file_id,'sourceSha256',m.source_sha256,'sourceSize',m.source_size,
    'format',m.format,'title',m.title,'artist',m.artist,'ownerUid',m.owner_uid,
    'legacyDerivativeSha256',m.legacy_derivative_sha256,
    'sharedWithDJ',m.shared_with_dj,'allowLocalPlayback',m.allow_local_playback,
    'allowAutoDJ',m.allow_autodj,'status',m.status,'revokedAt',m.revoked_at,
    'rights',jsonb_build_object('composition',m.composition_ok,'recording',m.recording_ok,
      'internetRadioColombia',m.internet_radio_colombia_ok,'evidenceRef',m.rights_evidence_ref,
      'sourceSha256',m.rights_source_sha256,'validUntil',floor(extract(epoch from m.rights_valid_until)*1000)::bigint)
  ) order by m.source_sha256) from cb_drive_private.master_catalog m
  where (m.owner_uid=u or m.shared_with_dj) and m.revoked_at is null and m.status not in ('revoked','rejected')),'[]'::jsonb);
end $$;
revoke all on function cb_drive_private.editorial_rows() from public,anon,authenticated;
grant usage on schema cb_drive_private to authenticated;
grant execute on function cb_drive_private.editorial_rows() to authenticated;
create function public.cb_dj_drive_editorial_rows() returns jsonb
language sql security invoker set search_path='' as $$select cb_drive_private.editorial_rows()$$;
revoke all on function public.cb_dj_drive_editorial_rows() from public,anon,authenticated;
grant execute on function public.cb_dj_drive_editorial_rows() to authenticated;
-- No default authorizations. Canonical IDs remain internal; load only owner-authorized musical sources from verified private manifest.
-- For declared musical sources: pending_review and local-only, shared=false, autoplay=false; never infer recording or broadcast rights.
-- The review transaction must not be promoted until the approved backend Drive identity and existing gateway are available.
rollback;
