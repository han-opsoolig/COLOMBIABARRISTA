-- Staging review only. DO NOT apply automatically. Requires existing reviewed cb_live_private grant schema.
begin;
create table cb_live_private.autodj_media_mapping(
 source_id text primary key references cb_live_private.broadcast_sources(source_id),
 station_id integer not null check(station_id>1),
 media_id integer not null check(media_id>0),
 media_unique_id text not null check(length(media_unique_id) between 8 and 200),
 song_id text not null check(length(song_id) between 8 and 128),
 media_size bigint not null check(media_size>0),
 media_mtime bigint not null check(media_mtime>0),
 media_sha256 text not null check(media_sha256 ~ '^[a-f0-9]{64}$'),
 title text not null check(length(title) between 1 and 120),
 artist text not null check(length(artist)<=100),
 evidence_reference text not null check(length(evidence_reference) between 8 and 1000),
 approved_by uuid not null references auth.users(id),
 approved_until timestamptz not null,
 revoked_at timestamptz,
 unique(station_id,media_id),unique(station_id,media_unique_id)
);
alter table cb_live_private.autodj_media_mapping enable row level security;
revoke all on cb_live_private.autodj_media_mapping from public,anon,authenticated;
-- Read only, fixed auth identity and role via previous reviewed current_grant.
-- In staging project only: operator pins a single synthetic station and uses separate catalogue.
create function cb_live_private.autodj_catalog() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare g jsonb;
begin
 g:=cb_live_private.current_grant();
 if (g->>'session_valid')::boolean is distinct from true or (g->>'is_dj')::boolean is distinct from true then
  raise exception 'dj_required' using errcode='42501';
 end if;
 if jsonb_typeof(g->'grant') is distinct from 'object' or jsonb_typeof(g#>'{grant,sourceIds}') is distinct from 'array' then return '[]'::jsonb; end if;
 return coalesce((select jsonb_agg(jsonb_build_object(
  'id',m.source_id,'stationId',m.station_id,'mediaId',m.media_id,'uniqueId',m.media_unique_id,'songId',m.song_id,
  'size',m.media_size,'mtime',m.media_mtime,'sha256',m.media_sha256,
  'title',m.title,'artist',m.artist,'allowAutoDJ',true) order by m.source_id)
 from cb_live_private.autodj_media_mapping m
 join cb_live_private.broadcast_sources s on s.source_id=m.source_id and s.media_sha256=m.media_sha256
 where m.source_id in (select jsonb_array_elements_text(g#>'{grant,sourceIds}'))
 and m.revoked_at is null and m.approved_until>now()
 and s.revoked_at is null and s.approved_until>now()),'[]'::jsonb);
end $$;
revoke all on function cb_live_private.autodj_catalog() from public,anon,authenticated;
grant execute on function cb_live_private.autodj_catalog() to authenticated;
create function public.cb_dj_autodj_catalog() returns jsonb
language sql stable security invoker set search_path='' as $$select cb_live_private.autodj_catalog()$$;
revoke all on function public.cb_dj_autodj_catalog() from public,anon,authenticated;
grant execute on function public.cb_dj_autodj_catalog() to authenticated;
-- No data, no auto-approval. Before apply, pin station_id at schema level (runtime also validates exact stationId) after approval;
-- prevent duplicate song metadata collisions at ingest via hash verification. Current RPC only for isolated staging catalogue.
rollback;
