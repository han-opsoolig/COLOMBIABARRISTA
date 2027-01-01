begin;
-- STAGING ONLY; preserve existing staff_admins and require_account. Fail rather than overwrite.
-- Colombia Barrista DJ base, staging SSO only. From production metadata; no users/roles seeded.
create table public.cb_radio_djs(user_id uuid primary key references auth.users(id) on delete cascade);
alter table public.cb_radio_djs enable row level security;
revoke all on public.cb_radio_djs from public,anon,authenticated;
grant select on public.cb_radio_djs to authenticated;
create policy cb_radio_read_own_role on public.cb_radio_djs for select to authenticated using(user_id=(select auth.uid()));
create table public.cb_radio_playlists(
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
 name text not null check(length(name)>=1 and length(name)<=100),
 tracks jsonb not null check(jsonb_typeof(tracks)='array' and jsonb_array_length(tracks)<=200 and octet_length(tracks::text)<=200000),
 updated_at timestamptz not null default now()
);
alter table public.cb_radio_playlists enable row level security;
revoke all on public.cb_radio_playlists from public,anon,authenticated;
grant select,insert,update,delete on public.cb_radio_playlists to authenticated;
create policy cb_radio_dj_own_lists on public.cb_radio_playlists for all to authenticated
 using(owner_id=(select auth.uid()) and exists(select 1 from public.cb_radio_djs d where d.user_id=(select auth.uid())))
 with check(owner_id=(select auth.uid()) and exists(select 1 from public.cb_radio_djs d where d.user_id=(select auth.uid())));
create function cb_chat_private.staff_me()
returns table(is_admin boolean,is_dj boolean)
language plpgsql stable security definer set search_path='' as $$
declare u uuid := cb_chat_private.require_account();
begin
  return query select exists(select 1 from cb_chat_private.staff_admins a where a.user_id=u),
                      exists(select 1 from public.cb_radio_djs d where d.user_id=u);
end $$;
create function public.cb_staff_me() returns table(is_admin boolean,is_dj boolean)
language sql stable security invoker set search_path='' as $$ select * from cb_chat_private.staff_me(); $$;

revoke execute on function cb_chat_private.staff_me(), public.cb_staff_me() from public,anon,authenticated;
grant usage on schema cb_chat_private to authenticated;
grant execute on function cb_chat_private.staff_me(), public.cb_staff_me() to authenticated;
-- Do not create any role mutation RPC. Defensive revoke if already present.
do $$ begin
 if to_regprocedure('public.cb_staff_set_role(text,text,boolean)') is not null then
  execute 'revoke execute on function public.cb_staff_set_role(text,text,boolean) from public,anon,authenticated';
 end if;
 if to_regprocedure('cb_chat_private.staff_set_role(text,text,boolean)') is not null then
  execute 'revoke execute on function cb_chat_private.staff_set_role(text,text,boolean) from public,anon,authenticated';
 end if;
end $$;
commit;
