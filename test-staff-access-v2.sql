-- STAGING ONLY. Run as an isolated test-database owner after both migrations.
-- In the same psql session, explicitly set this first: SET cb.test_environment='isolated-staging';
-- The fixtures are allocated UUIDs and invalid email addresses. Do not run on production.
begin;
do $$ begin if current_setting('cb.test_environment',true) is distinct from 'isolated-staging' then raise exception 'Refused: use the isolated staging database only'; end if; end $$;
insert into auth.users(id,email,created_at,email_confirmed_at) values
('6d654601-4a6d-441a-bfe7-22acb7530001','synth-admin1@example.invalid',now(),now()),
('6d654601-4a6d-441a-bfe7-22acb7530002','synth-dj1@example.invalid',now(),now()),
('6d654601-4a6d-441a-bfe7-22acb7530003','synth-dj2@example.invalid',now(),now()),
('6d654601-4a6d-441a-bfe7-22acb7530004','synth-listener@example.invalid',now(),now()),
('6d654601-4a6d-441a-bfe7-22acb7530005','synth-admin2@example.invalid',now(),now());
insert into auth.users(id,created_at,is_anonymous) values('6d654601-4a6d-441a-bfe7-22acb7530006',now(),true);
insert into public.cb_radio_djs(user_id) values('6d654601-4a6d-441a-bfe7-22acb7530002'),('6d654601-4a6d-441a-bfe7-22acb7530003');
insert into cb_chat_private.staff_admins(user_id) values('6d654601-4a6d-441a-bfe7-22acb7530001'),('6d654601-4a6d-441a-bfe7-22acb7530005');
insert into cb_chat_private.staff_handles(user_id,route_id,label) values
('6d654601-4a6d-441a-bfe7-22acb7530001','6d654601-4a6d-441a-bfe7-22acb7530011','SYNTH Admin A'),
('6d654601-4a6d-441a-bfe7-22acb7530002','6d654601-4a6d-441a-bfe7-22acb7530012','SYNTH DJ A'),
('6d654601-4a6d-441a-bfe7-22acb7530003','6d654601-4a6d-441a-bfe7-22acb7530013','SYNTH DJ B'),
('6d654601-4a6d-441a-bfe7-22acb7530005','6d654601-4a6d-441a-bfe7-22acb7530015','SYNTH Admin B');

set local role anon;
do $$ begin
  begin perform public.cb_chat_read(); raise exception 'Anon unexpectedly read chat'; exception when insufficient_privilege then null; end;
  begin perform public.cb_staff_me(); raise exception 'Anon unexpectedly passed staff gate'; exception when insufficient_privilege then null; end;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"6d654601-4a6d-441a-bfe7-22acb7530006","role":"authenticated","is_anonymous":true}',true);
do $$ begin
  begin perform public.cb_chat_read(); raise exception 'Anonymous Auth read chat'; exception when insufficient_privilege then null; end;
  begin perform public.cb_chat_post('fixture'); raise exception 'Anonymous Auth posted'; exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claims','{"sub":"6d654601-4a6d-441a-bfe7-22acb7530004","role":"authenticated","app_metadata":{"role":"admin"},"user_metadata":{"is_dj":true}}',true);
do $$ begin
  if exists(select 1 from public.cb_staff_me() where is_admin or is_dj) then raise exception 'Metadata escalated role'; end if;
  perform public.cb_chat_read();
  begin perform public.cb_chat_moderate(gen_random_uuid(),true); raise exception 'Listener unexpectedly moderated'; exception when insufficient_privilege then null; end;
  begin perform public.cb_dm_staff_directory(); raise exception 'Listener entered staff directory'; exception when insufficient_privilege then null; end;
  begin perform public.cb_dm_inbox(); raise exception 'Listener entered inbox'; exception when insufficient_privilege then null; end;
  begin perform public.cb_analytics_summary(14); raise exception 'Listener read analytics'; exception when insufficient_privilege then null; end;
  begin perform public.cb_staff_list(); raise exception 'Listener read staff roster'; exception when insufficient_privilege then null; end;
  begin perform public.cb_staff_set_role('synth-listener@example.invalid','admin',true); raise exception 'Listener escalated role'; exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claims','{"sub":"6d654601-4a6d-441a-bfe7-22acb7530002","role":"authenticated"}',true);
do $$ declare msg record; begin
  if not exists(select 1 from public.cb_staff_me() where is_dj and not is_admin) then raise exception 'Incorrect DJ role'; end if;
  if exists(select 1 from public.cb_dm_staff_directory() where not is_admin) then raise exception 'DJ saw same-role recipient'; end if;
  begin perform public.cb_dm_send('6d654601-4a6d-441a-bfe7-22acb7530013','fixture'); raise exception 'DJ-to-DJ send permitted'; exception when insufficient_privilege then null; end;
  select * into strict msg from public.cb_dm_send('6d654601-4a6d-441a-bfe7-22acb7530011','🎵 Hola, control');
  if not msg.is_mine or msg.message<>'🎵 Hola, control' or msg.thread_id is null then raise exception 'DJ send result wrong'; end if;
  perform set_config('cb.test_dm_thread',msg.thread_id::text,true);
  begin perform public.cb_dm_send('6d654601-4a6d-441a-bfe7-22acb7530011','Second instant message',msg.thread_id); raise exception using errcode='22023',message='DM rate limiter did not stop second send'; exception when raise_exception then null; end;
  begin perform count(*) from cb_chat_private.dm_messages; raise exception 'Private storage directly readable'; exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claims','{"sub":"6d654601-4a6d-441a-bfe7-22acb7530005","role":"authenticated"}',true);
do $$ begin
  if exists(select 1 from public.cb_dm_inbox() where thread_id=current_setting('cb.test_dm_thread')::uuid)
  then raise exception 'Other admin saw a private thread'; end if;
  begin perform public.cb_dm_send('6d654601-4a6d-441a-bfe7-22acb7530012','Wrong admin attempts reply',current_setting('cb.test_dm_thread')::uuid); raise exception 'Other admin replied to private thread'; exception when insufficient_privilege then null; end;
end $$;

select set_config('request.jwt.claims','{"sub":"6d654601-4a6d-441a-bfe7-22acb7530001","role":"authenticated"}',true);
do $$ declare msg record; public_id uuid; begin
  if not exists(select 1 from public.cb_staff_me() where is_admin and not is_dj) then raise exception 'Separate admin role expected'; end if;
  if not exists(select 1 from public.cb_dm_inbox() where message='🎵 Hola, control' and not is_mine) then raise exception 'Addressed admin missing DM'; end if;
  select * into strict msg from public.cb_dm_send('6d654601-4a6d-441a-bfe7-22acb7530012','Recibido.',current_setting('cb.test_dm_thread')::uuid);
  if not msg.is_mine then raise exception 'Admin reply result wrong'; end if;
  if (select count(*) from public.cb_analytics_summary(14))<>14 then raise exception 'Expected 14 days'; end if;
  if not exists(select 1 from public.cb_analytics_summary(14) a where a.day=(now() at time zone 'America/Bogota')::date and a.private_messages>=2 and a.signups>=5 and a.registered_users_total>=5)
  then raise exception 'Expected aggregate fixture numbers'; end if;
  select id into strict public_id from public.cb_chat_post('🧑🏽‍🎤 rehearsals only');
  if not public.cb_chat_moderate(public_id,true) then raise exception 'Admin-only moderation failed'; end if;
  if exists(select 1 from public.cb_chat_read() m where m.id=public_id) then raise exception 'Hidden chat message remained visible'; end if;
  if not public.cb_chat_moderate(public_id,false) then raise exception 'Unhide failed'; end if;
  if not public.cb_staff_set_role('synth-listener@example.invalid','dj',true) then raise exception 'Admin DJ grant not recorded'; end if;
  begin perform public.cb_staff_set_role('synth-admin1@example.invalid','admin',false); raise exception 'Admin self-demotion accepted'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
  if not exists(select 1 from cb_chat_private.staff_role_audit a where a.actor_id='6d654601-4a6d-441a-bfe7-22acb7530001'
    and a.subject_id='6d654601-4a6d-441a-bfe7-22acb7530004' and a.role_key='dj' and a.enabled)
  then raise exception 'Staff role grant missing audit trail'; end if;
end $$;
rollback;

