-- Staging only, review transaction. Exact rollback of authorization branch; no table DROP.
begin;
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
 if md5(def)<>'7f32485f19718e0598a4553915b83abe' or position(insertion||marker in def)=0 then raise exception 'gateway definition changed: no revert'; end if;
 execute replace(def,insertion||marker,marker);
 if md5(pg_get_functiondef('cb_chat_private.dj_upload_action(text,jsonb)'::regprocedure))<>'a786ea3a6fcecb1c2380bf04fe73bf08' then raise exception 'unexpected rollback definition'; end if;
end $migration$;
rollback;
