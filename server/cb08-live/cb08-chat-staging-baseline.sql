begin;
-- STAGING ONLY: no role changes, no existing function replacements, no catalog data.
create table cb_chat_private.authors (
  user_id uuid primary key references auth.users(id) on delete cascade,
  label text not null unique default ('Hincha ' || upper(left(replace(gen_random_uuid()::text,'-',''),12)))
);
create table cb_chat_private.messages (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references cb_chat_private.authors(user_id) on delete cascade,
  body text not null check(char_length(body) between 1 and 280 and octet_length(body) <= 1120),
  sent_at timestamptz not null default now(),
  hidden boolean not null default false,
  moderated_at timestamptz,
  moderated_by uuid references auth.users(id) on delete set null
);
alter table cb_chat_private.authors enable row level security;
alter table cb_chat_private.messages enable row level security;
revoke all on cb_chat_private.authors,cb_chat_private.messages from public,anon,authenticated;
create index cb_chat_visible_idx on cb_chat_private.messages(sent_at desc,id desc) where not hidden;
create index cb_chat_recent_idx on cb_chat_private.messages(sent_at desc,id desc);
create index cb_chat_author_rate_idx on cb_chat_private.messages(author_id,sent_at desc);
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



CREATE FUNCTION cb_chat_private.assert_dj()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin
  return cb_chat_private.require_staff();
end $function$;

CREATE FUNCTION cb_chat_private.moderate(p_id uuid, p_hidden boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid := cb_chat_private.assert_dj();
begin
 if p_id is null or p_hidden is null then
  raise exception using errcode='22023',message='Elige un mensaje y una acción.';
 end if;
 update cb_chat_private.messages m
 set hidden=p_hidden, moderated_at=clock_timestamp(), moderated_by=u
 where m.id=p_id;
 return found;
end;
$function$;

CREATE FUNCTION cb_chat_private.post(p_message text)
 RETURNS TABLE(id uuid, display_name text, message text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid := auth.uid(); body_text text; ts timestamptz;
begin
 if u is null or coalesce(auth.jwt()->>'is_anonymous','false')='true' then
  raise exception using errcode='42501',message='Inicia sesión para escribir en el chat.';
 end if;
 if p_message is null or octet_length(p_message)>4096 then
  raise exception using errcode='22023',message='Escribe un mensaje de 1 a 280 caracteres.';
 end if;
 body_text := btrim(regexp_replace(p_message,'[[:space:]]+',' ','g'));
 if char_length(body_text) not between 1 and 280 or exists (
  select 1 from regexp_split_to_table(body_text,'') as ch(c)
  where ascii(ch.c) between 1 and 31 or ascii(ch.c) between 127 and 159
 ) then
  raise exception using errcode='22023',message='Escribe un mensaje de 1 a 280 caracteres.';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(u::text,746291::bigint));
 ts := clock_timestamp();
 if exists(select 1 from cb_chat_private.messages m where m.author_id=u and m.sent_at>ts-interval '5 seconds') or
    (select count(*) from cb_chat_private.messages m where m.author_id=u and m.sent_at>ts-interval '15 minutes')>=30 then
  raise exception using errcode='P0001',message='Estás enviando mensajes muy rápido. Espera un momento.';
 end if;
 insert into cb_chat_private.authors(user_id) values(u) on conflict(user_id) do nothing;
 return query with ins as (
  insert into cb_chat_private.messages(author_id,body,sent_at) values(u,body_text,ts)
  returning messages.id,messages.author_id,messages.body,messages.sent_at
 ) select i.id,a.label,i.body,i.sent_at from ins i join cb_chat_private.authors a on a.user_id=i.author_id;
end;
$function$;

CREATE FUNCTION cb_chat_private.read_moderation()
 RETURNS TABLE(id uuid, display_name text, message text, created_at timestamp with time zone, hidden boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 perform cb_chat_private.assert_dj();
 return query select s.id,a.label,s.body,s.sent_at,s.hidden from
 (select m.id,m.author_id,m.body,m.sent_at,m.hidden from cb_chat_private.messages m
 order by m.sent_at desc,m.id desc limit 50) s
 join cb_chat_private.authors a on a.user_id=s.author_id order by s.sent_at,s.id;
end;
$function$;

CREATE FUNCTION cb_chat_private.read_visible()
 RETURNS TABLE(id uuid, display_name text, message text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform cb_chat_private.require_account();
  return query select s.id,a.label,s.body,s.sent_at from
    (select m.id,m.author_id,m.body,m.sent_at from cb_chat_private.messages m where not m.hidden
     order by m.sent_at desc,m.id desc limit 50) s
     join cb_chat_private.authors a on a.user_id=s.author_id order by s.sent_at,s.id;
end $function$;

CREATE FUNCTION public.cb_chat_moderate(p_id uuid, p_hidden boolean)
 RETURNS boolean
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select cb_chat_private.moderate(p_id,p_hidden); $function$;

CREATE FUNCTION public.cb_chat_post(p_message text)
 RETURNS TABLE(id uuid, display_name text, message text, created_at timestamp with time zone)
 LANGUAGE sql
 SET search_path TO ''
AS $function$ select * from cb_chat_private.post(p_message); $function$;

CREATE FUNCTION public.cb_chat_read()
 RETURNS TABLE(id uuid, display_name text, message text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
begin
  perform cb_chat_private.require_account();
  return query select * from cb_chat_private.read_visible();
end $function$;

CREATE FUNCTION public.cb_chat_read_moderation()
 RETURNS TABLE(id uuid, display_name text, message text, created_at timestamp with time zone, hidden boolean)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$ select * from cb_chat_private.read_moderation(); $function$;

revoke execute on function cb_chat_private.require_staff(),cb_chat_private.assert_dj(),cb_chat_private.moderate(uuid,boolean),cb_chat_private.post(text),cb_chat_private.read_moderation(),cb_chat_private.read_visible(),public.cb_chat_moderate(uuid,boolean),public.cb_chat_post(text),public.cb_chat_read(),public.cb_chat_read_moderation() from public,anon,authenticated;
grant execute on function cb_chat_private.moderate(uuid,boolean),cb_chat_private.post(text),cb_chat_private.read_moderation(),cb_chat_private.read_visible(),public.cb_chat_moderate(uuid,boolean),public.cb_chat_post(text),public.cb_chat_read(),public.cb_chat_read_moderation() to authenticated;
commit;
