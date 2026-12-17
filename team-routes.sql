begin;
-- Requires chat-schema.sql and staff-access-v2.sql. No match data is seeded.
create table cb_chat_private.route_teams (
  team_key text primary key,
  team_name text not null unique
);
insert into cb_chat_private.route_teams values
 ('AtleticoBucaramanga','Atlético Bucaramanga'),('AtleticoNacional','Atlético Nacional'),
 ('AmericaDeCali','América de Cali'),('Millonarios','Millonarios'),
 ('SantaFe','Independiente Santa Fe'),('Junior','Junior'),('DeportivoCali','Deportivo Cali'),
 ('Medellin','Independiente Medellín'),('OnceCaldas','Once Caldas'),('DeportesTolima','Deportes Tolima'),
 ('Pereira','Deportivo Pereira');

create function cb_chat_private.route_trusted_url(p_url text) returns boolean
language sql immutable security invoker set search_path='' as $$
 select p_url is null or (char_length(p_url)<=512 and
 p_url ~ '^https://((www\.)?(dimayor\.com\.co|fcf\.com\.co)|[a-z0-9-]+(\.[a-z0-9-]+)*\.gov\.co)(/[a-zA-Z0-9._~%/+,:-]*)?$');
$$;

create table cb_chat_private.team_routes (
 team_key text not null references cb_chat_private.route_teams(team_key),
 match_date date not null,
 title text not null check(char_length(title) between 1 and 120),
 city text not null check(char_length(city) between 1 and 100),
 venue text not null check(char_length(venue) between 1 and 140),
 details text not null check(char_length(details) <= 1000),
 source_url text check(cb_chat_private.route_trusted_url(source_url)),
 published boolean not null default false,
 updated_at timestamptz not null default now(),
 primary key(team_key,match_date)
);
create index cb_team_routes_by_date on cb_chat_private.team_routes(match_date,team_key);
create table cb_chat_private.team_route_audit (
 id uuid primary key default gen_random_uuid(),
 actor_id uuid references auth.users(id) on delete set null,
 team_key text not null,
 match_date date not null,
 action text not null check(action in ('create','update','publish','unpublish')),
 old_value jsonb,
 new_value jsonb not null,
 changed_at timestamptz not null default now()
);
alter table cb_chat_private.route_teams enable row level security;
alter table cb_chat_private.team_routes enable row level security;
alter table cb_chat_private.team_route_audit enable row level security;
revoke all on cb_chat_private.route_teams, cb_chat_private.team_routes, cb_chat_private.team_route_audit from public, anon, authenticated;

-- Accept canonical signup values or an explicitly recognized legacy/free-text alias.
-- Do not map any other text (including OtroEquipo) to a broad audience.
create function cb_chat_private.route_team_key(p_team text) returns text
language sql immutable security invoker set search_path='' as $$
 select case regexp_replace(lower(translate(left(coalesce(p_team,''),100),
  'ÁÉÍÓÚÜÑáéíóúüñ','AEIOUUNaeiouun')),'[^a-z0-9]','','g')
  when 'atleticobucaramanga' then 'AtleticoBucaramanga'
  when 'bucaramanga' then 'AtleticoBucaramanga'
  when 'atleticonacional' then 'AtleticoNacional'
  when 'nacional' then 'AtleticoNacional'
  when 'americadecali' then 'AmericaDeCali'
  when 'americacali' then 'AmericaDeCali'
  when 'millonarios' then 'Millonarios'
  when 'millonariosfc' then 'Millonarios'
  when 'santafe' then 'SantaFe'
  when 'independientesantafe' then 'SantaFe'
  when 'junior' then 'Junior'
  when 'juniorfc' then 'Junior'
  when 'juniordebarranquilla' then 'Junior'
  when 'deportivocali' then 'DeportivoCali'
  when 'medellin' then 'Medellin'
  when 'independientemedellin' then 'Medellin'
  when 'oncecaldas' then 'OnceCaldas'
  when 'deportestolima' then 'DeportesTolima'
  when 'tolima' then 'DeportesTolima'
  when 'pereira' then 'Pereira'
  when 'deportivopereira' then 'Pereira'
  else null end;
$$;

create function cb_chat_private.routes_for_member(p_date date default null)
returns table(team_key text,team_name text,match_date date,title text,city text,venue text,details text,source_url text)
language plpgsql stable security definer set search_path='' as $$
declare u uuid:=cb_chat_private.require_account();
  target_date date:=coalesce(p_date,(now() at time zone 'America/Bogota')::date);
  current_team text;
begin
 select cb_chat_private.route_team_key(a.raw_user_meta_data->>'equipo_favorito') into current_team
 from auth.users a where a.id=u;
 if current_team is null then return; end if;
 return query select r.team_key,t.team_name,r.match_date,r.title,r.city,r.venue,r.details,r.source_url
 from cb_chat_private.team_routes r join cb_chat_private.route_teams t on t.team_key=r.team_key
 where r.team_key=current_team and r.match_date=target_date and r.published;
end $$;

create function cb_chat_private.routes_list_admin(p_date date default null)
returns table(team_key text,team_name text,match_date date,title text,city text,venue text,details text,source_url text,published boolean,updated_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
declare target_date date:=coalesce(p_date,(now() at time zone 'America/Bogota')::date);
begin
 perform cb_chat_private.require_admin();
 return query select r.team_key,t.team_name,r.match_date,r.title,r.city,r.venue,r.details,r.source_url,r.published,r.updated_at
 from cb_chat_private.team_routes r join cb_chat_private.route_teams t on t.team_key=r.team_key
 where r.match_date=target_date order by t.team_name;
end $$;

create function cb_chat_private.routes_save_admin(p_team_key text,p_date date,p_title text,p_city text,p_venue text,p_details text,p_source_url text default null,p_published boolean default false)
returns boolean language plpgsql security definer set search_path='' as $$
declare actor uuid;
  before_value cb_chat_private.team_routes%rowtype;
  after_value cb_chat_private.team_routes%rowtype;
  source_value text:=nullif(btrim(p_source_url),'');
  action_name text;
begin
 perform pg_advisory_xact_lock_shared(6632481); -- staff role changes use exclusive lock
 actor:=cb_chat_private.require_admin();
 if p_date is null or not isfinite(p_date) or p_published is null or not exists
   (select 1 from cb_chat_private.route_teams t where t.team_key=p_team_key) then
   raise exception using errcode='22023',message='Selecciona equipo y fecha válidos.';
 end if;
 if coalesce(char_length(btrim(p_title)),0) not between 1 and 120 or
    coalesce(char_length(btrim(p_city)),0) not between 1 and 100 or
    coalesce(char_length(btrim(p_venue)),0) not between 1 and 140 or
    coalesce(char_length(p_details),0)>1000 then
   raise exception using errcode='22023',message='Revisa el título, la ciudad, el recinto y los detalles.';
 end if;
 if not cb_chat_private.route_trusted_url(source_value) then
   raise exception using errcode='22023',message='Usa un enlace HTTPS oficial de Dimayor, FCF o una entidad .gov.co.';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(p_team_key||'/'||p_date::text,412963::bigint));
 select r.* into before_value from cb_chat_private.team_routes r where r.team_key=p_team_key and r.match_date=p_date;
 if before_value.team_key is not null and
     (before_value.title,before_value.city,before_value.venue,before_value.details,before_value.source_url,before_value.published)
     is not distinct from
     (btrim(p_title),btrim(p_city),btrim(p_venue),btrim(coalesce(p_details,'')),source_value,p_published) then
   return false;
 end if;
 insert into cb_chat_private.team_routes(team_key,match_date,title,city,venue,details,source_url,published)
 values(p_team_key,p_date,btrim(p_title),btrim(p_city),btrim(p_venue),btrim(coalesce(p_details,'')),source_value,p_published)
 on conflict(team_key,match_date) do update set title=excluded.title,city=excluded.city,venue=excluded.venue,
   details=excluded.details,source_url=excluded.source_url,published=excluded.published,updated_at=clock_timestamp()
 returning * into after_value;
 action_name:=case when p_published and coalesce(before_value.published,false)=false then 'publish'
  when not p_published and coalesce(before_value.published,false)=true then 'unpublish'
  when before_value.team_key is null then 'create' else 'update' end;
 insert into cb_chat_private.team_route_audit(actor_id,team_key,match_date,action,old_value,new_value)
 values(actor,p_team_key,p_date,action_name,case when before_value.team_key is null then null else to_jsonb(before_value) end,to_jsonb(after_value));
 return true;
end $$;

create function public.cb_routes_my_team(p_date date default null)
returns table(team_key text,team_name text,match_date date,title text,city text,venue text,details text,source_url text)
language sql stable security invoker set search_path='' as $$select * from cb_chat_private.routes_for_member(p_date);$$;
create function public.cb_routes_admin_list(p_date date default null)
returns table(team_key text,team_name text,match_date date,title text,city text,venue text,details text,source_url text,published boolean,updated_at timestamptz)
language sql stable security invoker set search_path='' as $$select * from cb_chat_private.routes_list_admin(p_date);$$;
create function public.cb_routes_admin_save(p_team_key text,p_date date,p_title text,p_city text,p_venue text,p_details text,p_source_url text default null,p_published boolean default false)
returns boolean language sql security invoker set search_path='' as $$
 select cb_chat_private.routes_save_admin(p_team_key,p_date,p_title,p_city,p_venue,p_details,p_source_url,p_published);
$$;

revoke execute on function cb_chat_private.route_trusted_url(text),cb_chat_private.route_team_key(text),
  cb_chat_private.routes_for_member(date),cb_chat_private.routes_list_admin(date),
  cb_chat_private.routes_save_admin(text,date,text,text,text,text,text,boolean),
  public.cb_routes_my_team(date),public.cb_routes_admin_list(date),
  public.cb_routes_admin_save(text,date,text,text,text,text,text,boolean) from public, anon, authenticated;
grant execute on function cb_chat_private.routes_for_member(date),cb_chat_private.routes_list_admin(date),
  cb_chat_private.routes_save_admin(text,date,text,text,text,text,text,boolean),
  public.cb_routes_my_team(date),public.cb_routes_admin_list(date),
  public.cb_routes_admin_save(text,date,text,text,text,text,text,boolean) to authenticated;
commit;

