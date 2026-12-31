-- STAGING CANDIDATE ONLY. Requires chat-schema.sql and staff-access-v2.sql.
-- No forum, moderator, media, credentials or paid services are created by this migration.
begin;
create table cb_chat_private.world_forums(
 id uuid primary key default gen_random_uuid(), title text not null check(char_length(title) between 1 and 120),
 description text not null check(char_length(description) between 1 and 1000), starts_at timestamptz not null,
 status text not null default 'draft' check(status in ('draft','published','open','closed')),
 slide_text text not null default '' check(char_length(slide_text)<=2000), opened_at timestamptz,
 created_by uuid references auth.users(id) on delete set null, updated_at timestamptz not null default now()
);
create table cb_chat_private.world_moderators(
 forum_id uuid not null references cb_chat_private.world_forums(id) on delete restrict,
 user_id uuid not null references auth.users(id) on delete cascade,
 invited_by uuid references auth.users(id) on delete set null,
 invited_at timestamptz not null default now(), accepted_at timestamptz, revoked_at timestamptz,
 primary key(forum_id,user_id)
);
create table cb_chat_private.world_authors(
 forum_id uuid not null references cb_chat_private.world_forums(id) on delete restrict,
 user_id uuid not null references auth.users(id) on delete cascade,
 label text not null default ('Asistente '||upper(left(replace(gen_random_uuid()::text,'-',''),12))),
 primary key(forum_id,user_id), unique(forum_id,label)
);
create table cb_chat_private.world_messages(
 id uuid primary key default gen_random_uuid(), forum_id uuid not null references cb_chat_private.world_forums(id) on delete restrict,
 user_id uuid not null references auth.users(id) on delete cascade,
 body text not null check(char_length(body) between 1 and 280 and octet_length(body)<=1120),
 sent_at timestamptz not null default clock_timestamp(), hidden_at timestamptz, hidden_by uuid references auth.users(id) on delete set null
);
create table cb_chat_private.world_turns(
 id uuid primary key default gen_random_uuid(), forum_id uuid not null references cb_chat_private.world_forums(id) on delete restrict,
 user_id uuid not null references auth.users(id) on delete cascade,
 state text not null default 'pending' check(state in ('pending','granted','released')),
 requested_at timestamptz not null default clock_timestamp(), changed_at timestamptz not null default clock_timestamp()
);
create unique index world_turn_single_active on cb_chat_private.world_turns(forum_id,user_id) where state in ('pending','granted');
create unique index world_turn_single_granted on cb_chat_private.world_turns(forum_id) where state='granted';
create index world_chat_by_forum on cb_chat_private.world_messages(forum_id,sent_at desc);
create index world_chat_by_author on cb_chat_private.world_messages(user_id,sent_at desc);
create table cb_chat_private.world_audit(
 id uuid primary key default gen_random_uuid(), forum_id uuid not null references cb_chat_private.world_forums(id) on delete restrict,
 actor uuid references auth.users(id) on delete set null, action text not null, occurred_at timestamptz not null default clock_timestamp()
);
alter table cb_chat_private.world_forums enable row level security;
alter table cb_chat_private.world_moderators enable row level security;
alter table cb_chat_private.world_authors enable row level security;
alter table cb_chat_private.world_messages enable row level security;
alter table cb_chat_private.world_turns enable row level security;
alter table cb_chat_private.world_audit enable row level security;
revoke all on cb_chat_private.world_forums,cb_chat_private.world_moderators,cb_chat_private.world_authors,cb_chat_private.world_messages,cb_chat_private.world_turns,cb_chat_private.world_audit from public,anon,authenticated;
create function cb_chat_private.world_admin() returns uuid language plpgsql stable security definer set search_path='' as $$
declare u uuid;
begin
 u:=cb_chat_private.require_admin();
 if coalesce(auth.jwt()->>'aal','')<>'aal2' then raise exception using errcode='42501',message='Segundo factor requerido'; end if;
 return u;
end $$;
create function cb_chat_private.world_moderator(p_forum uuid,p_user uuid) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from cb_chat_private.world_moderators where forum_id=p_forum and user_id=p_user and accepted_at is not null and revoked_at is null)
$$;
create function cb_chat_private.world_lock_open(p_forum uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 perform 1 from cb_chat_private.world_forums where id=p_forum and status='open' for update;
 if not found then raise exception using errcode='42501',message='Foro no abierto'; end if;
end $$;
create function cb_chat_private.world_require_moderator(p_forum uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid:=cb_chat_private.require_account();
begin
 if not cb_chat_private.world_moderator(p_forum,u) then raise exception using errcode='42501',message='Acceso de moderación requerido';end if;
 return u;
end $$;
create function public.cb_world_public_agenda() returns table(id uuid,title text,description text,starts_at timestamptz,status text)
language sql stable security definer set search_path='' as $$
 select f.id,f.title,f.description,f.starts_at,f.status from cb_chat_private.world_forums f
 where f.status in ('published','open') order by f.starts_at limit 100
$$;
create function public.cb_world_member_agenda() returns table(id uuid,title text,description text,starts_at timestamptz,status text)
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=cb_chat_private.require_account();
begin return query select f.id,f.title,f.description,f.starts_at,f.status from cb_chat_private.world_forums f
where f.status in ('published','open') or (f.status='draft' and exists(select 1 from cb_chat_private.world_moderators m where m.forum_id=f.id and m.user_id=u and m.revoked_at is null))
order by f.starts_at limit 100;end $$;
create function public.cb_world_admin_agenda() returns table(id uuid,title text,description text,starts_at timestamptz,status text)
language plpgsql stable security definer set search_path='' as $$
begin perform cb_chat_private.world_admin();return query select f.id,f.title,f.description,f.starts_at,f.status from cb_chat_private.world_forums f order by f.starts_at desc limit 100;end $$;
create function public.cb_world_create(p_title text,p_description text,p_starts timestamptz) returns uuid
language plpgsql security definer set search_path='' as $$
declare u uuid:=cb_chat_private.world_admin(); fid uuid;
begin
 if p_starts is null or not isfinite(p_starts) or p_starts<now()-interval '1 day' then raise exception using errcode='22023',message='Fecha inválida';end if;
 insert into cb_chat_private.world_forums(title,description,starts_at,created_by) values(btrim(p_title),btrim(p_description),p_starts,u) returning id into fid;
 insert into cb_chat_private.world_audit(forum_id,actor,action) values(fid,u,'create');return fid;
end $$;
create function public.cb_world_invite(p_forum uuid,p_email text) returns boolean
language plpgsql security definer set search_path='' as $$
declare u uuid:=cb_chat_private.world_admin(); target uuid; n integer;
begin
 if p_email is null or char_length(p_email) not between 3 and 254 then raise exception using errcode='22023',message='Revisa el correo';end if;
 perform 1 from cb_chat_private.world_forums where id=p_forum and status in ('draft','published') for update;
 if not found then raise exception using errcode='22023',message='Foro no disponible';end if;
 select count(*),(array_agg(id))[1] into n,target from auth.users where lower(email)=lower(btrim(p_email)) and not is_anonymous and email_confirmed_at is not null;
 if n<>1 then raise exception using errcode='22023',message='No se completó la invitación';end if;
 insert into cb_chat_private.world_moderators(forum_id,user_id,invited_by) values(p_forum,target,u)
 on conflict(forum_id,user_id) do update set revoked_at=null,accepted_at=null,invited_by=excluded.invited_by,invited_at=now();
 insert into cb_chat_private.world_audit(forum_id,actor,action) values(p_forum,u,'invite');return true;
end $$;
create function public.cb_world_revoke_invite(p_forum uuid,p_email text) returns boolean
language plpgsql security definer set search_path='' as $
declare u uuid:=cb_chat_private.world_admin(); target uuid; n integer;
begin
 if p_email is null or char_length(p_email) not between 3 and 254 then raise exception using errcode='22023',message='Revisa el correo';end if;
 perform 1 from cb_chat_private.world_forums where id=p_forum and status<>'closed' for update;
 if not found then raise exception using errcode='22023',message='Foro no disponible';end if;
 select count(*),(array_agg(id))[1] into n,target from auth.users where lower(email)=lower(btrim(p_email)) and not is_anonymous;
 if n<>1 then raise exception using errcode='22023',message='No se completó la revocación';end if;
 update cb_chat_private.world_moderators set revoked_at=clock_timestamp() where forum_id=p_forum and user_id=target and revoked_at is null;
 if not found then raise exception using errcode='22023',message='No se completó la revocación';end if;
 if not exists(select 1 from cb_chat_private.world_moderators where forum_id=p_forum and accepted_at is not null and revoked_at is null) then
  update cb_chat_private.world_forums set status='closed',updated_at=now() where id=p_forum and status='open';
  if found then update cb_chat_private.world_turns set state='released',changed_at=now() where forum_id=p_forum and state in ('pending','granted'); end if;
 end if;
 insert into cb_chat_private.world_audit(forum_id,actor,action) values(p_forum,u,'revoke_invite');return true;
end $;
create function public.cb_world_accept_invite(p_forum uuid) returns boolean
language plpgsql security definer set search_path='' as $$
declare u uuid:=cb_chat_private.require_account();
begin
 update cb_chat_private.world_moderators set accepted_at=clock_timestamp() where forum_id=p_forum and user_id=u and accepted_at is null and revoked_at is null and exists(select 1 from cb_chat_private.world_forums where id=p_forum and status in ('draft','published'));
 if not found then raise exception using errcode='42501',message='Sin invitación activa';end if;
 insert into cb_chat_private.world_audit(forum_id,actor,action) values(p_forum,u,'accept');return true;
end $$;
create function public.cb_world_admin_status(p_forum uuid,p_status text) returns boolean
language plpgsql security definer set search_path='' as $$
declare u uuid:=cb_chat_private.world_admin(); old_status text;
begin
 select status into old_status from cb_chat_private.world_forums where id=p_forum for update;
 if not ((old_status='draft' and p_status='published') or (old_status='published' and p_status='open') or (old_status in ('open','published') and p_status='closed')) or old_status is null or p_status is null then raise exception using errcode='22023',message='Transición inválida';end if;
 if p_status='open' and not exists(select 1 from cb_chat_private.world_moderators where forum_id=p_forum and accepted_at is not null and revoked_at is null) then raise exception using errcode='22023',message='El moderador debe aceptar';end if;
 update cb_chat_private.world_forums set status=p_status,updated_at=now(),opened_at=case when p_status='open' then now() else opened_at end where id=p_forum;
 if p_status='closed' then update cb_chat_private.world_turns set state='released',changed_at=now() where forum_id=p_forum and state in ('pending','granted');end if;
 insert into cb_chat_private.world_audit(forum_id,actor,action) values(p_forum,u,p_status);return true;
end $$;
create function public.cb_world_room(p_forum uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=cb_chat_private.require_account(); f cb_chat_private.world_forums%rowtype; mod boolean; inv boolean; permitted boolean; active boolean;
begin
 select * into f from cb_chat_private.world_forums where id=p_forum;
 if not found then raise exception using errcode='42501',message='Acceso no disponible';end if;
 mod:=cb_chat_private.world_moderator(p_forum,u);
 inv:=exists(select 1 from cb_chat_private.world_moderators where forum_id=p_forum and user_id=u and accepted_at is null and revoked_at is null);
 permitted:=f.status in ('published','open') or (f.status='draft' and (mod or inv));
 if not permitted then raise exception using errcode='42501',message='Acceso no disponible';end if;
 active:=f.status='open';
 return jsonb_build_object('active',active,'can_enter',active,'can_moderate',active and mod,'invited',inv,'slide_text',case when active then f.slide_text else '' end,
 'my_turn',active and exists(select 1 from cb_chat_private.world_turns where forum_id=p_forum and user_id=u and state='granted'),
 'requested',active and exists(select 1 from cb_chat_private.world_turns where forum_id=p_forum and user_id=u and state='pending'),
 'messages',case when active then coalesce((select jsonb_agg(to_jsonb(x) order by x.sent_at) from
 (select m.id,a.label,m.body,m.sent_at from cb_chat_private.world_messages m join cb_chat_private.world_authors a on a.forum_id=m.forum_id and a.user_id=m.user_id
 where m.forum_id=p_forum and m.hidden_at is null order by m.sent_at desc limit 50)x),'[]'::jsonb) else '[]'::jsonb end,
 'queue',case when active and mod then coalesce((select jsonb_agg(to_jsonb(x) order by x.requested_at) from
 (select r.id,a.label,r.requested_at from cb_chat_private.world_turns r join cb_chat_private.world_authors a on a.forum_id=r.forum_id and a.user_id=r.user_id
 where r.forum_id=p_forum and r.state='pending' order by r.requested_at limit 100)x),'[]'::jsonb) else '[]'::jsonb end);
end $$;
create function public.cb_world_post(p_forum uuid,p_body text) returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=cb_chat_private.require_account();
begin
 perform cb_chat_private.world_lock_open(p_forum);
 perform pg_advisory_xact_lock(hashtextextended(u::text,49281));
 if exists(select 1 from cb_chat_private.world_messages where user_id=u and sent_at>clock_timestamp()-interval '3 seconds') then raise exception using errcode='22023',message='Espera antes de enviar';end if;
 insert into cb_chat_private.world_authors(forum_id,user_id) values(p_forum,u) on conflict do nothing;
 insert into cb_chat_private.world_messages(forum_id,user_id,body) values(p_forum,u,btrim(p_body));return true;
end $$;
create function public.cb_world_request_turn(p_forum uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=cb_chat_private.require_account();
begin
 perform cb_chat_private.world_lock_open(p_forum);
 if exists(select 1 from cb_chat_private.world_turns where forum_id=p_forum and user_id=u and requested_at>clock_timestamp()-interval '10 seconds') then raise exception using errcode='22023',message='Espera antes de solicitar';end if;
 insert into cb_chat_private.world_authors(forum_id,user_id) values(p_forum,u) on conflict do nothing;
 insert into cb_chat_private.world_turns(forum_id,user_id) values(p_forum,u);return true;
end $$;
create function public.cb_world_grant_turn(p_forum uuid,p_request uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid;
begin
 perform cb_chat_private.world_lock_open(p_forum);u:=cb_chat_private.world_require_moderator(p_forum);
 if not exists(select 1 from cb_chat_private.world_turns where id=p_request and forum_id=p_forum and state='pending') then raise exception using errcode='22023',message='Solicitud inválida';end if;
 update cb_chat_private.world_turns set state='released',changed_at=now() where forum_id=p_forum and state='granted';
 update cb_chat_private.world_turns set state='granted',changed_at=now() where id=p_request and forum_id=p_forum and state='pending';
 insert into cb_chat_private.world_audit(forum_id,actor,action) values(p_forum,u,'grant_turn');return true;
end $$;
create function public.cb_world_release_turn(p_forum uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid;
begin
 perform cb_chat_private.world_lock_open(p_forum);u:=cb_chat_private.world_require_moderator(p_forum);
 update cb_chat_private.world_turns set state='released',changed_at=now() where forum_id=p_forum and state='granted';
 insert into cb_chat_private.world_audit(forum_id,actor,action) values(p_forum,u,'release_turn');return true;
end $$;
create function public.cb_world_present(p_forum uuid,p_text text) returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid;
begin
 perform cb_chat_private.world_lock_open(p_forum);u:=cb_chat_private.world_require_moderator(p_forum);
 update cb_chat_private.world_forums set slide_text=btrim(p_text),updated_at=now() where id=p_forum;
 insert into cb_chat_private.world_audit(forum_id,actor,action) values(p_forum,u,'present');return true;
end $$;
create function public.cb_world_hide_message(p_forum uuid,p_message uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid;
begin
 perform cb_chat_private.world_lock_open(p_forum);u:=cb_chat_private.world_require_moderator(p_forum);
 update cb_chat_private.world_messages set hidden_at=now(),hidden_by=u where forum_id=p_forum and id=p_message and hidden_at is null;
 if not found then raise exception using errcode='22023',message='Mensaje inválido';end if;
 insert into cb_chat_private.world_audit(forum_id,actor,action) values(p_forum,u,'hide_message');return true;
end $$;
revoke execute on function cb_chat_private.world_admin(),cb_chat_private.world_moderator(uuid,uuid),cb_chat_private.world_lock_open(uuid),cb_chat_private.world_require_moderator(uuid) from public,anon,authenticated;
revoke execute on function public.cb_world_public_agenda(),public.cb_world_member_agenda(),public.cb_world_admin_agenda(),public.cb_world_create(text,text,timestamptz),public.cb_world_invite(uuid,text),public.cb_world_revoke_invite(uuid,text),public.cb_world_accept_invite(uuid),public.cb_world_admin_status(uuid,text),public.cb_world_room(uuid),public.cb_world_post(uuid,text),public.cb_world_request_turn(uuid),public.cb_world_grant_turn(uuid,uuid),public.cb_world_release_turn(uuid),public.cb_world_present(uuid,text),public.cb_world_hide_message(uuid,uuid) from public,anon,authenticated;
grant execute on function public.cb_world_public_agenda() to anon,authenticated;
grant execute on function public.cb_world_member_agenda(),public.cb_world_admin_agenda(),public.cb_world_create(text,text,timestamptz),public.cb_world_invite(uuid,text),public.cb_world_revoke_invite(uuid,text),public.cb_world_accept_invite(uuid),public.cb_world_admin_status(uuid,text),public.cb_world_room(uuid),public.cb_world_post(uuid,text),public.cb_world_request_turn(uuid),public.cb_world_grant_turn(uuid,uuid),public.cb_world_release_turn(uuid),public.cb_world_present(uuid,text),public.cb_world_hide_message(uuid,uuid) to authenticated;
commit;
