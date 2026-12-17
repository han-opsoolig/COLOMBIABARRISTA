-- ISOLATED STAGING ONLY. Before running: SET cb.test_environment='isolated-staging';
begin;
do $$ begin if current_setting('cb.test_environment',true) is distinct from 'isolated-staging' then raise exception 'Isolated staging only'; end if; end $$;
insert into auth.users(id,email,email_confirmed_at,created_at,raw_user_meta_data,is_anonymous) values
 ('d131e962-93e4-42d6-9764-6852b5800011','calendar-admin@example.invalid',now(),now(),'{}',false),
 ('d131e962-93e4-42d6-9764-6852b5800012','calendar-a@example.invalid',now(),now(),'{"equipo_favorito":"Atlético Bucaramanga"}',false),
 ('d131e962-93e4-42d6-9764-6852b5800013','calendar-b@example.invalid',now(),now(),'{"equipo_favorito":"AtleticoNacional"}',false),
 ('d131e962-93e4-42d6-9764-6852b5800014','calendar-otro@example.invalid',now(),now(),'{"equipo_favorito":"Fixture Otro Equipo"}',false),
 ('d131e962-93e4-42d6-9764-6852b5800015',null,null,now(),'{"equipo_favorito":"AtleticoBucaramanga"}',true);
insert into cb_chat_private.staff_admins(user_id) values('d131e962-93e4-42d6-9764-6852b5800011');
set local role anon;
do $$ begin
 begin perform public.cb_routes_my_team(); raise exception 'Anonymous SQL role read calendar'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"d131e962-93e4-42d6-9764-6852b5800011","role":"authenticated"}',true);
do $$ declare d date:=(now() at time zone 'America/Bogota')::date; begin
 if not public.cb_routes_admin_save('AtleticoBucaramanga',d,'Prueba A','Ciudad A','Recinto A','Prueba','https://dimayor.com.co/calendario/',true) then raise exception 'Admin publish failed'; end if;
 if public.cb_routes_admin_save('AtleticoBucaramanga',d,'Prueba A','Ciudad A','Recinto A','Prueba','https://dimayor.com.co/calendario/',true) then raise exception 'Identical save should be no-op'; end if;
 if not public.cb_routes_admin_save('AtleticoNacional',d,'Prueba B','Ciudad B','Recinto B','Prueba',null,false) then raise exception 'Admin draft failed'; end if;
 if (select count(*) from public.cb_routes_admin_list())<>2 then raise exception 'Admin should see published + draft'; end if;
 begin perform public.cb_routes_admin_save('Junior',d,'Válido','Ciudad C','Recinto C','','http://example.invalid/',true); raise exception 'HTTP source unexpectedly accepted'; exception when invalid_parameter_value then null; end;
 begin perform public.cb_routes_admin_save('OtroEquipo',d,'Válido','Ciudad C','Recinto C','',null,true); raise exception 'Untyped team unexpectedly accepted'; exception when invalid_parameter_value then null; end;
end $$;
select set_config('request.jwt.claims','{"sub":"d131e962-93e4-42d6-9764-6852b5800012","role":"authenticated","user_metadata":{"equipo_favorito":"AtleticoNacional","role":"admin"}}',true);
do $$ begin
 if (select count(*) from public.cb_routes_my_team())<>1 or not exists(select 1 from public.cb_routes_my_team() where team_key='AtleticoBucaramanga' and title='Prueba A') then raise exception 'Stored team preference not enforced'; end if;
 if exists(select 1 from public.cb_routes_my_team(((now() at time zone 'America/Bogota')::date)+1)) then raise exception 'Wrong date'; end if;
 begin perform public.cb_routes_admin_list(); raise exception 'Member read admin list'; exception when insufficient_privilege then null; end;
 begin perform public.cb_routes_admin_save('AtleticoBucaramanga',current_date,'Título','Ciudad','Recinto','',null,true); raise exception 'Non-admin changed route'; exception when insufficient_privilege then null; end;
 begin perform count(*) from cb_chat_private.team_routes; raise exception 'Member read private rows'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims','{"sub":"d131e962-93e4-42d6-9764-6852b5800013","role":"authenticated"}',true);
do $$ begin if exists(select 1 from public.cb_routes_my_team()) then raise exception 'Draft visible'; end if; end $$;
select set_config('request.jwt.claims','{"sub":"d131e962-93e4-42d6-9764-6852b5800014","role":"authenticated"}',true);
do $$ begin if exists(select 1 from public.cb_routes_my_team()) then raise exception 'Unknown custom team saw another route'; end if; end $$;
select set_config('request.jwt.claims','{"sub":"d131e962-93e4-42d6-9764-6852b5800015","role":"authenticated","is_anonymous":true}',true);
do $$ begin
 begin perform public.cb_routes_my_team(); raise exception 'Anonymous Auth user read calendar'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims','{"sub":"d131e962-93e4-42d6-9764-6852b5800011","role":"authenticated"}',true);
do $$ declare d date:=(now() at time zone 'America/Bogota')::date; begin
 if not public.cb_routes_admin_save('AtleticoBucaramanga',d,'Prueba A','Ciudad A','Recinto A','Prueba','https://dimayor.com.co/calendario/',false) then raise exception 'Unpublish failed'; end if;
end $$;
reset role;
do $$ begin
 if (select count(*) from cb_chat_private.team_route_audit)<>3 or
    not exists(select 1 from cb_chat_private.team_route_audit where action='publish' and old_value is null) or
    not exists(select 1 from cb_chat_private.team_route_audit where action='unpublish' and old_value->>'published'='true' and new_value->>'published'='false') then
    raise exception 'Audit incomplete';
 end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"d131e962-93e4-42d6-9764-6852b5800012","role":"authenticated"}',true);
do $$ begin if exists(select 1 from public.cb_routes_my_team()) then raise exception 'Unpublished route still visible'; end if; end $$;
reset role;
rollback;

