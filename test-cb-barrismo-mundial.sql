-- ISOLATED STAGING ONLY. Requires world candidate and prior schemas.
begin;
do $$ begin if current_setting('cb.test_environment',true) is distinct from 'isolated-staging' then raise exception 'Isolated staging only';end if;end $$;
insert into auth.users(id,email,email_confirmed_at,created_at,raw_user_meta_data,is_anonymous) values
 ('b7b43171-5a1d-4cc0-8270-5a1000000011','world-admin@example.invalid',now(),now(),'{}',false),
 ('b7b43171-5a1d-4cc0-8270-5a1000000012','world-moderator@example.invalid',now(),now(),'{}',false),
 ('b7b43171-5a1d-4cc0-8270-5a1000000013','world-member@example.invalid',now(),now(),'{}',false),
 ('b7b43171-5a1d-4cc0-8270-5a1000000014','world-member2@example.invalid',now(),now(),'{}',false);
insert into cb_chat_private.staff_admins(user_id) values('b7b43171-5a1d-4cc0-8270-5a1000000011');
set local role anon;
do $$ begin
 if exists(select 1 from public.cb_world_public_agenda() where title='World synthetic test') then raise exception 'Unexpected fixture'; end if;
 begin perform public.cb_world_room(gen_random_uuid());raise exception 'Anonymous room read';exception when insufficient_privilege then null;end;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"b7b43171-5a1d-4cc0-8270-5a1000000011","role":"authenticated","aal":"aal1"}',true);
do $$ begin begin perform public.cb_world_create('World synthetic test','Test description',now());raise exception 'Admin bypassed MFA';exception when insufficient_privilege then null;end;end $$;
select set_config('request.jwt.claims','{"sub":"b7b43171-5a1d-4cc0-8270-5a1000000011","role":"authenticated","aal":"aal2"}',true);
select set_config('cb.world_test_forum',public.cb_world_create('World synthetic test','Test description',now())::text,true);
do $$ declare f uuid:=current_setting('cb.world_test_forum')::uuid; begin
 perform public.cb_world_invite(f,'world-moderator@example.invalid');
 if exists(select 1 from public.cb_world_public_agenda() where id=f) then raise exception 'Draft leaked';end if;
 perform public.cb_world_admin_status(f,'published');
 begin perform public.cb_world_admin_status(f,'open');raise exception 'Opened without accepted moderator';exception when invalid_parameter_value then null;end;
end $$;
select set_config('request.jwt.claims','{"sub":"b7b43171-5a1d-4cc0-8270-5a1000000013","role":"authenticated","aal":"aal2","user_metadata":{"role":"admin"}}',true);
do $$ declare f uuid:=current_setting('cb.world_test_forum')::uuid;begin
 begin perform public.cb_world_accept_invite(f);raise exception 'Wrong user accepted';exception when insufficient_privilege then null;end;
 begin perform public.cb_world_admin_agenda();raise exception 'Member saw admin agenda';exception when insufficient_privilege then null;end;
 begin perform public.cb_world_post(f,'Closed chat');raise exception 'Posted before open';exception when insufficient_privilege then null;end;
 begin perform count(*) from cb_chat_private.world_messages;raise exception 'Member read private table';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claims','{"sub":"b7b43171-5a1d-4cc0-8270-5a1000000012","role":"authenticated","aal":"aal1"}',true);
do $$ declare f uuid:=current_setting('cb.world_test_forum')::uuid;begin perform public.cb_world_accept_invite(f);end $$;
select set_config('request.jwt.claims','{"sub":"b7b43171-5a1d-4cc0-8270-5a1000000011","role":"authenticated","aal":"aal2"}',true);
do $$ begin perform public.cb_world_admin_status(current_setting('cb.world_test_forum')::uuid,'open');end $$;
select set_config('request.jwt.claims','{"sub":"b7b43171-5a1d-4cc0-8270-5a1000000013","role":"authenticated","aal":"aal1"}',true);
do $$ declare f uuid:=current_setting('cb.world_test_forum')::uuid;begin
 perform public.cb_world_post(f,'Synthetic message');
 perform public.cb_world_request_turn(f);
 if (public.cb_world_room(f)->>'requested')::boolean is not true then raise exception 'Queue request absent';end if;
 if jsonb_array_length(public.cb_world_room(f)->'queue')<>0 then raise exception 'Queue leaked to attendee';end if;
 begin perform public.cb_world_present(f,'Unauthorized');raise exception 'Attendee altered presentation';exception when insufficient_privilege then null;end;
end $$;
select set_config('request.jwt.claims','{"sub":"b7b43171-5a1d-4cc0-8270-5a1000000012","role":"authenticated","aal":"aal1"}',true);
do $$ declare f uuid:=current_setting('cb.world_test_forum')::uuid;req uuid; msg uuid;begin
 req:=(public.cb_world_room(f)->'queue'->0->>'id')::uuid;
 msg:=(public.cb_world_room(f)->'messages'->0->>'id')::uuid;
 perform public.cb_world_grant_turn(f,req);
 perform public.cb_world_present(f,'Test slide');
 perform public.cb_world_hide_message(f,msg);
end $$;
select set_config('request.jwt.claims','{"sub":"b7b43171-5a1d-4cc0-8270-5a1000000013","role":"authenticated","aal":"aal1"}',true);
do $$ declare f uuid:=current_setting('cb.world_test_forum')::uuid;begin
 if (public.cb_world_room(f)->>'my_turn')::boolean is not true then raise exception 'Grant absent';end if;
 if public.cb_world_room(f)->>'slide_text'<>'Test slide' then raise exception 'Slide absent';end if;
 if jsonb_array_length(public.cb_world_room(f)->'messages')<>0 then raise exception 'Hidden message visible';end if;
end $$;
select set_config('request.jwt.claims','{"sub":"b7b43171-5a1d-4cc0-8270-5a1000000011","role":"authenticated","aal":"aal2"}',true);
do $$ begin perform public.cb_world_admin_status(current_setting('cb.world_test_forum')::uuid,'closed');end $$;
select set_config('request.jwt.claims','{"sub":"b7b43171-5a1d-4cc0-8270-5a1000000013","role":"authenticated","aal":"aal1"}',true);
do $$ declare f uuid:=current_setting('cb.world_test_forum')::uuid;begin
 begin perform public.cb_world_room(f);raise exception 'Closed room accessed';exception when insufficient_privilege then null;end;
end $$;
reset role;
rollback;
