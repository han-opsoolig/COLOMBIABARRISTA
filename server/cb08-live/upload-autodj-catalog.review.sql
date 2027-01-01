-- CB08 staging-only: authoritative uploaded source catalogue; no approvals, no user or track writes.
begin;
alter table cb_live_private.broadcast_sources
 add column composition_ok boolean not null default false,
 add column recording_ok boolean not null default false,
 add column internet_radio_colombia_ok boolean not null default false;
create function cb_live_private.upload_autodj_catalog() returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
declare g jsonb; u uuid:=auth.uid();
begin
 g:=cb_live_private.current_grant();
 if u is null or (g->>'session_valid')::boolean is distinct from true or (g->>'is_dj')::boolean is distinct from true or g->>'uid' is distinct from u::text then
  raise exception 'dj_required' using errcode='42501';
 end if;
 if jsonb_typeof(g->'grant') is distinct from 'object' or jsonb_typeof(g#>'{grant,sourceIds}') is distinct from 'array' then return '[]'::jsonb; end if;
 return coalesce((select jsonb_agg(jsonb_build_object(
  'id',x.id,'title',x.title,'artist',x.artist,'sourceSha256',x.sha256,'sourceSize',x.size,
  'version',floor(extract(epoch from x.updated_at)*1000)::bigint::text,'format',x.format,
  'ownerUid',x.owner,'uploadReviewStatus',x.status,
  'reviewedByDifferentOwner',true,
  'rights',jsonb_build_object('composition',s.composition_ok,'recording',s.recording_ok,
    'internetRadioColombia',s.internet_radio_colombia_ok,'evidenceRef','broadcast-registry:'||s.source_id,
    'sourceSha256',s.media_sha256,'validUntil',floor(extract(epoch from s.approved_until)*1000)::bigint)
 ) order by x.id)
 from cb_chat_private.dj_uploads x join cb_live_private.broadcast_sources s on s.source_id=x.id::text and s.media_sha256=x.sha256
 where x.owner=u and x.status='approved_local_playback' and x.reviewed_by is not null and x.reviewed_by<>u
 and s.reviewed_by<>u and s.revoked_at is null and s.approved_until>now()
 and s.composition_ok and s.recording_ok and s.internet_radio_colombia_ok
 and s.source_id in (select jsonb_array_elements_text(g#>'{grant,sourceIds}'))),'[]'::jsonb);
end;
$fn$;
revoke all on function cb_live_private.upload_autodj_catalog() from public,anon,authenticated;
grant execute on function cb_live_private.upload_autodj_catalog() to authenticated;
create function public.cb_dj_upload_autodj_catalog() returns jsonb
language sql stable security invoker set search_path='' as $fn$
 select cb_live_private.upload_autodj_catalog()
$fn$;
revoke all on function public.cb_dj_upload_autodj_catalog() from public,anon,authenticated;
grant execute on function public.cb_dj_upload_autodj_catalog() to authenticated;
rollback;
