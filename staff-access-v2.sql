begin;
-- Apply after the base DJ tables and cb_chat migration. Test in staging first.
create table cb_chat_private.staff_admins (
  user_id uuid primary key references auth.users(id) on delete restrict,
  granted_at timestamptz not null default now()
);
create table cb_chat_private.staff_handles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  route_id uuid not null unique default gen_random_uuid(),
  label text not null unique default ('Equipo ' || upper(left(replace(gen_random_uuid()::text,'-',''),12)))
);
create table cb_chat_private.staff_role_audit (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users(id) on delete set null,
  subject_id uuid references auth.users(id) on delete set null,
  role_key text not null check(role_key in ('admin','dj')),
  enabled boolean not null,
  reason text not null check(reason in ('bootstrap','admin_decision')),
  occurred_at timestamptz not null default now()
);
create table cb_chat_private.dm_threads (
  id uuid primary key default gen_random_uuid(),
  dj_id uuid not null references auth.users(id) on delete cascade,
  admin_id uuid not null references auth.users(id) on delete cascade,
  check(dj_id<>admin_id),
  unique(dj_id,admin_id)
);
create table cb_chat_private.dm_messages (
  id uuid primary key default gen_random_uuid(),
  thread_id uuid not null references cb_chat_private.dm_threads(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check(char_length(body) between 1 and 280 and octet_length(body)<=1120),
  sent_at timestamptz not null default now()
);
alter table cb_chat_private.staff_admins enable row level security;
alter table cb_chat_private.staff_handles enable row level security;
alter table cb_chat_private.staff_role_audit enable row level security;
alter table cb_chat_private.dm_threads enable row level security;
alter table cb_chat_private.dm_messages enable row level security;
revoke all on all tables in schema cb_chat_private from public, anon, authenticated;
create index cb_dm_by_admin on cb_chat_private.dm_threads(admin_id);
create index cb_dm_by_thread on cb_chat_private.dm_messages(thread_id,sent_at desc,id desc);
create index cb_dm_sender_rate on cb_chat_private.dm_messages(sender_id,sent_at desc);
create index cb_dm_metrics_day on cb_chat_private.dm_messages(sent_at);

-- Seed handles for existing DJs; bootstrap admin separately via an exact, private verified account match.
insert into cb_chat_private.staff_handles(user_id)
select d.user_id from public.cb_radio_djs d;

create function cb_chat_private.require_account() returns uuid
language plpgsql stable security invoker set search_path='' as $$
declare u uuid := auth.uid();
begin
  if u is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' then
    raise exception using errcode='42501',message='Inicia sesión para acceder.';
  end if;
  return u;
end $$;
create function cb_chat_private.require_admin() returns uuid
language plpgsql stable security invoker set search_path='' as $$
declare u uuid := cb_chat_private.require_account();
begin
  if not exists(select 1 from cb_chat_private.staff_admins a where a.user_id=u) then
    raise exception using errcode='42501',message='Se requiere acceso de administrador.';
  end if;
  return u;
end $$;
create function cb_chat_private.require_staff() returns uuid
language plpgsql stable security invoker set search_path='' as $$
declare u uuid := cb_chat_private.require_account();
begin
  if not exists(select 1 from cb_chat_private.staff_admins a where a.user_id=u)
     and not exists(select 1 from public.cb_radio_djs d where d.user_id=u) then
    raise exception using errcode='42501',message='Solo DJs y administradores.';
  end if;
  return u;
end $$;

create function cb_chat_private.staff_me()
returns table(is_admin boolean,is_dj boolean)
language plpgsql stable security definer set search_path='' as $$
declare u uuid := cb_chat_private.require_account();
begin
  return query select exists(select 1 from cb_chat_private.staff_admins a where a.user_id=u),
                      exists(select 1 from public.cb_radio_djs d where d.user_id=u);
end $$;
create function cb_chat_private.staff_list()
returns table(user_id uuid,display_name text,is_admin boolean,is_dj boolean)
language plpgsql stable security definer set search_path='' as $$
begin
  perform cb_chat_private.require_admin();
  return query select h.route_id,h.label,(a.user_id is not null),(d.user_id is not null)
    from cb_chat_private.staff_handles h
    left join cb_chat_private.staff_admins a on a.user_id=h.user_id
    left join public.cb_radio_djs d on d.user_id=h.user_id
    where a.user_id is not null or d.user_id is not null
    order by h.label;
end $$;
comment on function cb_chat_private.staff_list() is 'Returns routing handles in user_id, not Auth account IDs.';

create function cb_chat_private.staff_set_role(p_email text,p_role text,p_enabled boolean)
returns boolean
language plpgsql security definer set search_path='' as $$
declare actor uuid; target_user uuid; changed boolean; matches bigint;
begin
  -- Serialize before re-checking caller role; a concurrent removal cannot authorize a stale grant.
  perform pg_advisory_xact_lock(6632481);
  actor := cb_chat_private.require_admin();
  if p_role is null or p_role not in ('admin','dj') or p_enabled is null or p_email is null
     or char_length(p_email) not between 3 and 254 then
    raise exception using errcode='22023',message='Indica cuenta, rol y acción válidos.';
  end if;
  select count(*), (array_agg(u.id))[1] into matches,target_user from auth.users u
    where lower(u.email)=lower(btrim(p_email)) and (not p_enabled or u.email_confirmed_at is not null);
  if matches<>1 then
    raise exception using errcode='22023',message='No se encontró una cuenta compatible y única.';
  end if;
  if actor=target_user then
    raise exception using errcode='42501',message='No puedes cambiar tus propios roles.';
  end if;
  if p_role='admin' and p_enabled then
    insert into cb_chat_private.staff_admins(user_id) values(target_user) on conflict do nothing;
    changed:=found;
  elsif p_role='admin' then
    if (select count(*) from cb_chat_private.staff_admins)<=1 then
      raise exception using errcode='42501',message='Debe quedar un administrador.';
    end if;
    delete from cb_chat_private.staff_admins a where a.user_id=target_user;
    changed:=found;
  elsif p_enabled then
    insert into public.cb_radio_djs(user_id) values(target_user) on conflict do nothing;
    changed:=found;
  else
    delete from public.cb_radio_djs d where d.user_id=target_user;
    changed:=found;
  end if;
  if p_enabled then
    insert into cb_chat_private.staff_handles(user_id) values(target_user) on conflict(user_id) do nothing;
  end if;
  if changed then
    insert into cb_chat_private.staff_role_audit(actor_id,subject_id,role_key,enabled,reason)
      values(actor,target_user,p_role,p_enabled,'admin_decision');
  end if;
  return changed;
end $$;

create function cb_chat_private.dm_directory()
returns table(recipient_id uuid,display_name text,is_admin boolean,is_dj boolean)
language plpgsql stable security definer set search_path='' as $$
declare u uuid := cb_chat_private.require_staff();
begin
  return query select h.route_id,h.label,a.user_id is not null,d.user_id is not null
    from cb_chat_private.staff_handles h
    left join cb_chat_private.staff_admins a on a.user_id=h.user_id
    left join public.cb_radio_djs d on d.user_id=h.user_id
    where h.user_id<>u and
        ((a.user_id is not null and exists(select 1 from public.cb_radio_djs mx where mx.user_id=u)) or
         (d.user_id is not null and exists(select 1 from cb_chat_private.staff_admins mx where mx.user_id=u)))
    order by h.label;
end $$;
create function cb_chat_private.dm_inbox()
returns table(id uuid,thread_id uuid,peer_id uuid,display_name text,message text,created_at timestamptz,is_mine boolean)
language plpgsql stable security definer set search_path='' as $$
declare u uuid := cb_chat_private.require_staff();
begin
  return query select r.id,r.thread_id,r.route_id,r.label,r.body,r.sent_at,r.sender_id=u from (
    select m.id,m.thread_id,h.route_id,h.label,m.body,m.sent_at,m.sender_id
    from cb_chat_private.dm_threads t join cb_chat_private.dm_messages m on m.thread_id=t.id
    join public.cb_radio_djs d on d.user_id=t.dj_id
    join cb_chat_private.staff_admins a on a.user_id=t.admin_id
    join cb_chat_private.staff_handles h on h.user_id=case when t.dj_id=u then t.admin_id else t.dj_id end
    where u in (t.dj_id,t.admin_id)
    order by m.sent_at desc,m.id desc limit 100
  ) r order by r.sent_at,r.id;
end $$;
create function cb_chat_private.dm_send(p_recipient uuid,p_message text,p_thread uuid default null)
returns table(id uuid,thread_id uuid,peer_id uuid,display_name text,message text,created_at timestamptz,is_mine boolean)
language plpgsql security definer set search_path='' as $$
declare u uuid; recipient_user uuid; recipient_label text; dj_user uuid; admin_user uuid;
        conversation uuid; body_text text; ts timestamptz; mid uuid;
begin
  -- Shared lock with role changes; concurrent sends remain independent by account.
  perform pg_advisory_xact_lock_shared(6632481);
  u := cb_chat_private.require_staff();
  select h.user_id,h.label into recipient_user,recipient_label from cb_chat_private.staff_handles h
    where h.route_id=p_recipient;
  if recipient_user is null or recipient_user=u then
    raise exception using errcode='42501',message='Conversación no disponible.';
  end if;
  if p_thread is not null then
    select t.dj_id,t.admin_id,t.id into dj_user,admin_user,conversation from cb_chat_private.dm_threads t
      where t.id=p_thread and ((t.dj_id=u and t.admin_id=recipient_user) or
                               (t.dj_id=recipient_user and t.admin_id=u));
  elsif exists(select 1 from cb_chat_private.staff_admins a where a.user_id=u) and
        exists(select 1 from public.cb_radio_djs d where d.user_id=recipient_user) then
    admin_user:=u; dj_user:=recipient_user;
  else
    dj_user:=u; admin_user:=recipient_user;
  end if;
  if dj_user is null or admin_user is null or
     not exists(select 1 from public.cb_radio_djs d where d.user_id=dj_user) or
     not exists(select 1 from cb_chat_private.staff_admins a where a.user_id=admin_user) then
    raise exception using errcode='42501',message='Conversación no disponible.';
  end if;
  if p_message is null or octet_length(p_message)>4096 then
    raise exception using errcode='22023',message='Escribe un mensaje de 1 a 280 caracteres.';
  end if;
  body_text:=btrim(regexp_replace(p_message,'[[:space:]]+',' ','g'));
  if char_length(body_text) not between 1 and 280 or body_text ~ '[[:cntrl:]]' then
    raise exception using errcode='22023',message='Escribe un mensaje de 1 a 280 caracteres.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(u::text,675491::bigint));
  ts:=clock_timestamp();
  if exists(select 1 from cb_chat_private.dm_messages m where m.sender_id=u and m.sent_at>ts-interval '5 seconds') or
     (select count(*) from cb_chat_private.dm_messages m where m.sender_id=u and m.sent_at>ts-interval '15 minutes')>=30 then
    raise exception using errcode='P0001',message='Estás enviando mensajes muy rápido. Espera un momento.';
  end if;
  if conversation is null then
    insert into cb_chat_private.dm_threads(dj_id,admin_id) values(dj_user,admin_user)
      on conflict(dj_id,admin_id) do nothing;
    select t.id into strict conversation from cb_chat_private.dm_threads t where t.dj_id=dj_user and t.admin_id=admin_user;
  end if;
  insert into cb_chat_private.dm_messages(thread_id,sender_id,body,sent_at) values(conversation,u,body_text,ts)
    returning dm_messages.id into mid;
  return query select mid,conversation,p_recipient,recipient_label,body_text,ts,true;
end $$;

create function cb_chat_private.analytics_summary(p_days integer default 14)
returns table(day date,public_messages integer,private_messages integer,registered_users_total bigint,signups bigint)
language plpgsql stable security definer set search_path='' as $$
declare today date := (now() at time zone 'America/Bogota')::date;
        start_day date := today-(greatest(1,least(31,coalesce(p_days,14)))-1);
begin
  perform cb_chat_private.require_admin();
  return query with bars as (
    select b::date as d from generate_series(start_day::timestamp,today::timestamp,interval '1 day') b
  ), band as (
    select start_day::timestamp at time zone 'America/Bogota' as cutoff
  ), new_accounts as (
    select (u.created_at at time zone 'America/Bogota')::date as d,count(*) as total
    from auth.users u cross join band
    where not u.is_anonymous and u.created_at>=band.cutoff group by 1
  ), account_total as (
    select count(*) as total from auth.users u where not u.is_anonymous
  ), pub as (
    select (m.sent_at at time zone 'America/Bogota')::date as d,count(*)::integer as total
      from cb_chat_private.messages m cross join band
      where m.sent_at>=band.cutoff and not m.hidden group by 1
  ), priv as (
    select (m.sent_at at time zone 'America/Bogota')::date as d,count(*)::integer as total
      from cb_chat_private.dm_messages m cross join band
      where m.sent_at>=band.cutoff group by 1
  )
  select bars.d,coalesce(pub.total,0),coalesce(priv.total,0),account_total.total,coalesce(new_accounts.total,0)
    from bars cross join account_total left join pub on pub.d=bars.d left join priv on priv.d=bars.d
    left join new_accounts on new_accounts.d=bars.d order by bars.d;
end $$;

-- Existing moderation helpers call this internal gate. Both actual staff roles qualify;
-- the name is kept for compatibility. Guests are rejected by require_account().
create or replace function cb_chat_private.assert_dj() returns uuid
language plpgsql stable security invoker set search_path='' as $$
begin
  return cb_chat_private.require_staff();
end $$;
revoke execute on function cb_chat_private.assert_dj() from public, anon, authenticated;
revoke execute on function cb_chat_private.post(text), public.cb_chat_post(text),
  cb_chat_private.read_moderation(), public.cb_chat_read_moderation(),
  cb_chat_private.moderate(uuid,boolean), public.cb_chat_moderate(uuid,boolean) from public, anon;

-- Reuse the existing read projection, but require a non-guest account.
create or replace function public.cb_chat_read()
returns table(id uuid,display_name text,message text,created_at timestamptz)
language plpgsql stable security invoker set search_path='' as $$
begin
  perform cb_chat_private.require_account();
  return query select * from cb_chat_private.read_visible();
end $$;
-- Check every private entry point too; anon auth JWTs receive the authenticated database role.
revoke execute on function cb_chat_private.read_visible(), public.cb_chat_read() from public, anon, authenticated;
-- Real accounts only, including for direct DB invocation via exposed public wrapper.
-- Recreate the existing read helper with the same result contract.
create or replace function cb_chat_private.read_visible()
returns table(id uuid,display_name text,message text,created_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
  perform cb_chat_private.require_account();
  return query select s.id,a.label,s.body,s.sent_at from
    (select m.id,m.author_id,m.body,m.sent_at from cb_chat_private.messages m where not m.hidden
     order by m.sent_at desc,m.id desc limit 50) s
     join cb_chat_private.authors a on a.user_id=s.author_id order by s.sent_at,s.id;
end $$;

create function public.cb_staff_me() returns table(is_admin boolean,is_dj boolean)
language sql stable security invoker set search_path='' as $$ select * from cb_chat_private.staff_me(); $$;
create function public.cb_staff_list() returns table(user_id uuid,display_name text,is_admin boolean,is_dj boolean)
language sql stable security invoker set search_path='' as $$ select * from cb_chat_private.staff_list(); $$;
create function public.cb_staff_set_role(p_email text,p_role text,p_enabled boolean) returns boolean
language sql security invoker set search_path='' as $$ select cb_chat_private.staff_set_role(p_email,p_role,p_enabled); $$;
create function public.cb_dm_staff_directory() returns table(recipient_id uuid,display_name text,is_admin boolean,is_dj boolean)
language sql stable security invoker set search_path='' as $$ select * from cb_chat_private.dm_directory(); $$;
create function public.cb_dm_inbox()
returns table(id uuid,thread_id uuid,peer_id uuid,display_name text,message text,created_at timestamptz,is_mine boolean)
language sql stable security invoker set search_path='' as $$ select * from cb_chat_private.dm_inbox(); $$;
create function public.cb_dm_send(p_recipient uuid,p_message text,p_thread uuid default null)
returns table(id uuid,thread_id uuid,peer_id uuid,display_name text,message text,created_at timestamptz,is_mine boolean)
language sql security invoker set search_path='' as $$ select * from cb_chat_private.dm_send(p_recipient,p_message,p_thread); $$;
create function public.cb_analytics_summary(p_days integer default 14)
returns table(day date,public_messages integer,private_messages integer,registered_users_total bigint,signups bigint)
language sql stable security invoker set search_path='' as $$ select * from cb_chat_private.analytics_summary(p_days); $$;

revoke execute on function
  cb_chat_private.require_account(), cb_chat_private.require_admin(), cb_chat_private.require_staff(),
  cb_chat_private.staff_me(), cb_chat_private.staff_list(), cb_chat_private.staff_set_role(text,text,boolean),
  cb_chat_private.dm_directory(), cb_chat_private.dm_inbox(), cb_chat_private.dm_send(uuid,text,uuid),
  cb_chat_private.analytics_summary(integer), public.cb_staff_me(), public.cb_staff_list(),
  public.cb_staff_set_role(text,text,boolean), public.cb_dm_staff_directory(), public.cb_dm_inbox(),
  public.cb_dm_send(uuid,text,uuid), public.cb_analytics_summary(integer)
from public, anon, authenticated;
revoke usage on schema cb_chat_private from anon;
grant usage on schema cb_chat_private to authenticated;
grant execute on function
  cb_chat_private.require_account(), cb_chat_private.read_visible(), public.cb_chat_read(),
  cb_chat_private.staff_me(), cb_chat_private.staff_list(), cb_chat_private.staff_set_role(text,text,boolean),
  cb_chat_private.dm_directory(), cb_chat_private.dm_inbox(), cb_chat_private.dm_send(uuid,text,uuid),
  cb_chat_private.analytics_summary(integer), public.cb_staff_me(), public.cb_staff_list(),
  public.cb_staff_set_role(text,text,boolean), public.cb_dm_staff_directory(), public.cb_dm_inbox(),
  public.cb_dm_send(uuid,text,uuid), public.cb_analytics_summary(integer)
to authenticated;
commit;
