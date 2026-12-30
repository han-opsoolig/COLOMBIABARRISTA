begin;
create table cb_chat_private.room_state(singleton boolean primary key default true check(singleton),title text not null check(char_length(title) between 1 and 80 and octet_length(title)<=320),revision uuid not null default gen_random_uuid(),changed_at timestamptz not null default now());
insert into cb_chat_private.room_state(title) values('Chat en vivo');
create table cb_chat_private.mutes(user_id uuid primary key references cb_chat_private.authors(user_id) on delete cascade,until_at timestamptz not null,revision uuid not null default gen_random_uuid());
create table cb_chat_private.room_control_audit(id uuid primary key default gen_random_uuid(),actor_id uuid references auth.users(id) on delete set null,target_id uuid references auth.users(id) on delete set null,action text not null check(action in ('title','mute','unmute')),occurred_at timestamptz not null default now());
alter table cb_chat_private.room_state enable row level security;
alter table cb_chat_private.mutes enable row level security;
alter table cb_chat_private.room_control_audit enable row level security;
revoke all on cb_chat_private.room_state,cb_chat_private.mutes,cb_chat_private.room_control_audit from public,anon,authenticated;
create function cb_chat_private.require_dj_control() returns uuid language plpgsql security invoker set search_path='' as $$ declare u uuid; begin
 perform pg_advisory_xact_lock_shared(6632481);
 u:=cb_chat_private.require_account();
 if not exists(select 1 from public.cb_radio_djs d where d.user_id=u) then raise exception using errcode='42501',message='Se requiere permiso DJ vigente.'; end if; return u;
end $$;
create function cb_chat_private.room_read() returns table(title text,revision uuid,muted_until timestamptz,can_control boolean) language plpgsql stable security definer set search_path='' as $$ declare u uuid:=cb_chat_private.require_account(); begin
 return query select r.title,r.revision,case when exists(select 1 from public.cb_radio_djs d where d.user_id=u) or exists(select 1 from cb_chat_private.staff_admins a where a.user_id=u) then null else (select m.until_at from cb_chat_private.mutes m where m.user_id=u and m.until_at>now()) end,exists(select 1 from public.cb_radio_djs d where d.user_id=u) from cb_chat_private.room_state r where r.singleton;
end $$;
create function cb_chat_private.room_set_title(p_title text,p_revision uuid) returns boolean language plpgsql security definer set search_path='' as $$ declare u uuid:=cb_chat_private.require_dj_control(); t text; begin
 if p_title is null or octet_length(p_title)>320 or p_revision is null then raise exception using errcode='22023',message='Título inválido.'; end if;
 t:=btrim(regexp_replace(p_title,'[[:space:]]+',' ','g'));
 if char_length(t) not between 1 and 80 or t ~ '[[:cntrl:]]' then raise exception using errcode='22023',message='Título inválido.'; end if;
 update cb_chat_private.room_state r set title=t,revision=gen_random_uuid(),changed_at=clock_timestamp() where r.singleton and r.revision=p_revision;
 if not found then return false; end if;
 insert into cb_chat_private.room_control_audit(actor_id,action) values(u,'title');return true;
end $$;
create function cb_chat_private.mute_message(p_message_id uuid,p_minutes integer) returns boolean language plpgsql security definer set search_path='' as $$ declare u uuid:=cb_chat_private.require_dj_control(); target_user uuid; begin
 if p_message_id is null or p_minutes is null or p_minutes not in (15,60,240) then raise exception using errcode='22023',message='Silencio inválido.'; end if;
 select m.author_id into target_user from cb_chat_private.messages m where m.id=p_message_id;
 if target_user is null or target_user=u or exists(select 1 from public.cb_radio_djs d where d.user_id=target_user) or exists(select 1 from cb_chat_private.staff_admins a where a.user_id=target_user) then raise exception using errcode='42501',message='Usuario no silenciable.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(target_user::text,746291::bigint));
 insert into cb_chat_private.mutes(user_id,until_at) values(target_user,clock_timestamp()+make_interval(mins=>p_minutes)) on conflict(user_id) do update set until_at=greatest(cb_chat_private.mutes.until_at,excluded.until_at),revision=gen_random_uuid();
 insert into cb_chat_private.room_control_audit(actor_id,target_id,action) values(u,target_user,'mute');return true;
end $$;
create function cb_chat_private.list_mutes() returns table(display_name text,muted_until timestamptz,revision uuid) language plpgsql security definer set search_path='' as $$ begin
 perform cb_chat_private.require_dj_control();
 return query select a.label,m.until_at,m.revision from cb_chat_private.mutes m join cb_chat_private.authors a on a.user_id=m.user_id where m.until_at>now() and not exists(select 1 from public.cb_radio_djs d where d.user_id=m.user_id) and not exists(select 1 from cb_chat_private.staff_admins s where s.user_id=m.user_id) order by m.until_at,a.label;
end $$;
create function cb_chat_private.unmute(p_alias text,p_revision uuid) returns boolean language plpgsql security definer set search_path='' as $$ declare u uuid:=cb_chat_private.require_dj_control(); target_user uuid; begin
 if p_alias is null or char_length(p_alias)>80 or p_revision is null then raise exception using errcode='22023',message='Selección inválida.'; end if;
 select a.user_id into target_user from cb_chat_private.authors a where a.label=p_alias;
 if target_user is null then return false; end if;
 perform pg_advisory_xact_lock(hashtextextended(target_user::text,746291::bigint));
 update cb_chat_private.mutes m set until_at=clock_timestamp(),revision=gen_random_uuid() where m.user_id=target_user and m.revision=p_revision;
 if not found then return false; end if;
 insert into cb_chat_private.room_control_audit(actor_id,target_id,action) values(u,target_user,'unmute');return true;
end $$;
create function cb_chat_private.enforce_mute() returns trigger language plpgsql security definer set search_path='' as $$ begin
 perform pg_advisory_xact_lock(hashtextextended(new.author_id::text,746291::bigint));
 if exists(select 1 from cb_chat_private.mutes m where m.user_id=new.author_id and m.until_at>clock_timestamp()) and not exists(select 1 from public.cb_radio_djs d where d.user_id=new.author_id) and not exists(select 1 from cb_chat_private.staff_admins a where a.user_id=new.author_id) then raise exception using errcode='CBM01',message='No puedes escribir mientras tengas un silencio activo.'; end if;return new;
end $$;
create trigger cb_chat_mute_guard before insert on cb_chat_private.messages for each row execute function cb_chat_private.enforce_mute();
create function public.cb_chat_room_state() returns table(title text,revision uuid,muted_until timestamptz,can_control boolean) language sql stable security invoker set search_path='' as $$ select * from cb_chat_private.room_read(); $$;
create function public.cb_chat_room_set_title(p_title text,p_revision uuid) returns boolean language sql security invoker set search_path='' as $$ select cb_chat_private.room_set_title(p_title,p_revision); $$;
create function public.cb_chat_mute_message(p_message_id uuid,p_minutes integer) returns boolean language sql security invoker set search_path='' as $$ select cb_chat_private.mute_message(p_message_id,p_minutes); $$;
create function public.cb_chat_list_mutes() returns table(display_name text,muted_until timestamptz,revision uuid) language sql security invoker set search_path='' as $$ select * from cb_chat_private.list_mutes(); $$;
create function public.cb_chat_unmute(p_alias text,p_revision uuid) returns boolean language sql security invoker set search_path='' as $$ select cb_chat_private.unmute(p_alias,p_revision); $$;
revoke execute on function cb_chat_private.require_dj_control(),cb_chat_private.enforce_mute(),cb_chat_private.room_read(),cb_chat_private.room_set_title(text,uuid),cb_chat_private.mute_message(uuid,integer),cb_chat_private.list_mutes(),cb_chat_private.unmute(text,uuid),public.cb_chat_room_state(),public.cb_chat_room_set_title(text,uuid),public.cb_chat_mute_message(uuid,integer),public.cb_chat_list_mutes(),public.cb_chat_unmute(text,uuid) from public,anon,authenticated;
grant execute on function cb_chat_private.room_read(),cb_chat_private.room_set_title(text,uuid),cb_chat_private.mute_message(uuid,integer),cb_chat_private.list_mutes(),cb_chat_private.unmute(text,uuid),public.cb_chat_room_state(),public.cb_chat_room_set_title(text,uuid),public.cb_chat_mute_message(uuid,integer),public.cb_chat_list_mutes(),public.cb_chat_unmute(text,uuid) to authenticated;
commit;
