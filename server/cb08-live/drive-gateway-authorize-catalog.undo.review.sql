-- Staging only, review transaction. Exact rollback of authorization branch; no table DROP.
begin;
do $migration$ declare def text; marker constant text := $marker$ admin_ok:=exists(select 1 from cb_chat_private.staff_admins a where a.user_id=u);$marker$; insertion constant text := $branch$ -- CB08 Drive catalogue authorization: all existing gateway checks precede this branch.
 if p_action='authorize_catalog' then
  if p_data <> '{}'::jsonb then return jsonb_build_object('ok',false,'code',400);end if;
  return jsonb_build_object('ok',true,'value',true);
 end if;
$branch$;
begin
 def:=pg_get_functiondef('cb_chat_private.dj_upload_action(text,jsonb)'::regprocedure);
 if md5(def)<>'4bc87c4d5ffa5de8aab731c50dd1d56c' or position(insertion||marker in def)=0 then raise exception 'gateway definition changed: no revert'; end if;
 execute replace(def,insertion||marker,marker);
 if md5(pg_get_functiondef('cb_chat_private.dj_upload_action(text,jsonb)'::regprocedure))<>'a786ea3a6fcecb1c2380bf04fe73bf08' then raise exception 'unexpected rollback definition'; end if;
end $migration$;
rollback;
