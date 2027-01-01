-- STAGING ONLY: exact applied guard, review transaction. Do not apply on production.
begin;
do $guard$
declare d text; a aclitem[]; o oid;
begin
 select pg_get_functiondef(p.oid),p.proacl,p.proowner into d,a,o from pg_proc p where p.oid='cb_live_private.current_grant()'::regprocedure;
 if md5(d)<>'b172d18d7811d155b7ac8c0102ec6cf4' or (length(d)-length(replace(d,$old$where s.source_id=any(gr.source_ids) and s.revoked_at is null and s.approved_until>now()$old$,'')))/length($old$where s.source_id=any(gr.source_ids) and s.revoked_at is null and s.approved_until>now()$old$)<>1 then raise exception 'baseline mismatch';end if;
 d:=replace(d,$old$where s.source_id=any(gr.source_ids) and s.revoked_at is null and s.approved_until>now()$old$,$new$where s.source_id=any(gr.source_ids) and s.revoked_at is null and s.approved_until>now()
   and (s.source_id !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' or
     (s.composition_ok and s.recording_ok and s.internet_radio_colombia_ok and s.reviewed_by<>u
      and exists(select 1 from cb_chat_private.dj_uploads x where x.id::text=s.source_id and x.owner=u
       and x.sha256=s.media_sha256 and x.status='approved_local_playback' and x.reviewed_by is not null and x.reviewed_by<>u)))$new$);
 if md5(d)<>'6107a6d86a7f852b547fda3b36cce261' then raise exception 'candidate mismatch';end if;
 execute d;
 if md5(pg_get_functiondef('cb_live_private.current_grant()'::regprocedure))<>'6107a6d86a7f852b547fda3b36cce261' or exists(select 1 from pg_proc p where p.oid='cb_live_private.current_grant()'::regprocedure and (p.proacl is distinct from a or p.proowner is distinct from o)) then raise exception 'readback mismatch';end if;
end
$guard$;
rollback;
