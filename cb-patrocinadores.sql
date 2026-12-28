-- Candidata de migración: misma administración CB, sin roles nuevos.
-- Antes de activar: crear bucket PRIVADO cb-patrocinadores mediante API Storage
-- (3 MB, image/png, image/jpeg, image/webp, video/mp4), verificar cuota y QA independiente.
-- No modifica ni agrega permisos sobre otros buckets, usuarios o recursos.
create schema if not exists cb_portal_content;
revoke all on schema cb_portal_content from public, anon, authenticated;
create table cb_portal_content.sponsors(
 id uuid primary key default gen_random_uuid(),
 name text not null check(char_length(name) between 1 and 80),
 title text not null check(char_length(title) between 1 and 100),
 summary text not null check(char_length(summary) between 1 and 240),
 href text not null check(char_length(href) between 10 and 500),
 media_path text not null,
 rights_reference text not null check(char_length(btrim(rights_reference)) between 8 and 240),
 rights_confirmed_by uuid not null,
 rights_confirmed_at timestamptz not null default now(),
 media_type text not null check(media_type in ('image','video')),
 starts_at timestamptz not null, ends_at timestamptz not null check(ends_at>starts_at),
 sort_order integer not null default 0 check(sort_order between 0 and 100),
 state text not null default 'draft' check(state in ('draft','approved','published','paused','archived')),
 revision integer not null default 1 check(revision>0),
 updated_at timestamptz not null default now()
);
create table cb_portal_content.sponsor_audit(
 id bigint generated always as identity primary key, sponsor_id uuid not null references cb_portal_content.sponsors(id),
 actor_id uuid not null, action text not null check(action in ('create','edit','approve','publish','pause','archive','draft')),
 revision integer not null, media_path text not null, rights_reference text not null, rights_confirmed_by uuid not null, rights_confirmed_at timestamptz not null, occurred_at timestamptz not null default now()
);
-- A reservation occupies one of 40 slots until bound permanently or verified cleaned.
-- Released path records remain as evidence; never recycle a path or delete a bound object.
create table cb_portal_content.sponsor_media_reservations(
 path text primary key, slot integer not null check(slot between 1 and 40),
 actor_id uuid not null, state text not null check(state in ('reserved','bound','cleanup','released')),
 created_at timestamptz not null default now(), expires_at timestamptz not null default now()+interval '30 minutes',
 bound_at timestamptz, cleanup_by uuid, cleanup_at timestamptz, released_at timestamptz
);
create unique index sponsor_active_slot on cb_portal_content.sponsor_media_reservations(slot) where state<>'released';
alter table cb_portal_content.sponsor_media_reservations enable row level security;
revoke all on cb_portal_content.sponsor_media_reservations from public,anon,authenticated;
alter table cb_portal_content.sponsors enable row level security;
alter table cb_portal_content.sponsor_audit enable row level security;
revoke all on cb_portal_content.sponsors,cb_portal_content.sponsor_audit from public,anon,authenticated;
revoke all on sequence cb_portal_content.sponsor_audit_id_seq from public,anon,authenticated;

create function cb_portal_content.sponsor_admin_allowed() returns boolean language plpgsql stable security definer set search_path='' as $$
begin perform cb_chat_private.require_admin();return coalesce(auth.jwt()->>'aal','')='aal2';exception when insufficient_privilege then return false;end $$;
create function cb_portal_content.sponsor_media_public(p_path text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from cb_portal_content.sponsors s where s.media_path=p_path and s.state='published' and s.starts_at<=now() and s.ends_at>now())
$$;
create function cb_portal_content.sponsor_reserve(p_extension text) returns table(path text) language plpgsql security definer set search_path='' as $$
declare actor uuid; free_slot int; reserved_path text;
begin
 actor:=cb_chat_private.require_admin();
 if not cb_portal_content.sponsor_admin_allowed() then raise exception using errcode='42501',message='Verifica el segundo factor.';end if;
 if p_extension is null or p_extension not in ('png','jpg','jpeg','webp','mp4') then raise exception using errcode='22023',message='Recurso inválido.';end if;
 perform pg_advisory_xact_lock(6632481);
 select n into free_slot from generate_series(1,40) n where not exists(select 1 from cb_portal_content.sponsor_media_reservations r where r.slot=n and r.state<>'released') order by n limit 1;
 if free_slot is null then raise exception using errcode='22023',message='Cuota de recursos agotada; revisa reservas huérfanas.';end if;
 reserved_path:='assets/'||gen_random_uuid()::text||'.'||p_extension;
 insert into cb_portal_content.sponsor_media_reservations(path,slot,actor_id,state) values(reserved_path,free_slot,actor,'reserved');
 return query select reserved_path;
end $$;
create function cb_portal_content.sponsor_upload_allowed(p_path text) returns boolean language plpgsql volatile security definer set search_path='' as $$
begin
 if not cb_portal_content.sponsor_admin_allowed() then return false;end if;
 -- Serialize with binding/cleanup, hold lock until the Storage INSERT commits.
 perform pg_advisory_xact_lock(6632481);
 return exists(select 1 from cb_portal_content.sponsor_media_reservations r where r.path=p_path and r.actor_id=(auth.jwt()->>'sub')::uuid and r.state='reserved' and r.expires_at>now());
end $$;
create function cb_portal_content.sponsor_orphans() returns table(path text,created_at timestamptz,state text) language plpgsql stable security definer set search_path='' as $$
begin
 perform cb_chat_private.require_admin();
 if not cb_portal_content.sponsor_admin_allowed() then raise exception using errcode='42501',message='Verifica el segundo factor.';end if;
 return query select r.path,r.created_at,r.state from cb_portal_content.sponsor_media_reservations r where r.state in ('reserved','cleanup') and r.expires_at<=now() and r.bound_at is null order by r.created_at limit 40;
end $$;
create function cb_portal_content.sponsor_cleanup(p_path text,p_action text) returns table(path text,state text) language plpgsql security definer set search_path='' as $$
declare actor uuid; r cb_portal_content.sponsor_media_reservations%rowtype;
begin
 actor:=cb_chat_private.require_admin();
 if not cb_portal_content.sponsor_admin_allowed() then raise exception using errcode='42501',message='Verifica el segundo factor.';end if;
 perform pg_advisory_xact_lock(6632481);
 select * into r from cb_portal_content.sponsor_media_reservations m where m.path=p_path for update;
 if not found or r.bound_at is not null or r.expires_at>now() or exists(select 1 from cb_portal_content.sponsor_audit a where a.media_path=p_path)
 or exists(select 1 from cb_portal_content.sponsors s where s.media_path=p_path) then raise exception using errcode='22023',message='Recurso protegido o reserva vigente.';end if;
 if p_action='begin' and r.state in ('reserved','cleanup') then
   update cb_portal_content.sponsor_media_reservations m set state='cleanup',cleanup_by=actor,cleanup_at=coalesce(m.cleanup_at,now()) where m.path=p_path returning * into r;
 elsif p_action='finish' and r.state='cleanup' then
   if exists(select 1 from storage.objects o where o.bucket_id='cb-patrocinadores' and o.name=p_path) then raise exception using errcode='22023',message='Recurso todavía presente; no se liberó cuota.';end if;
   update cb_portal_content.sponsor_media_reservations m set state='released',released_at=now() where m.path=p_path returning * into r;
 else raise exception using errcode='22023',message='Transición de limpieza inválida.';end if;
 return query select r.path,r.state;
end $$;
create function cb_portal_content.sponsor_delete_allowed(p_path text) returns boolean language plpgsql volatile security definer set search_path='' as $$
begin
 if not cb_portal_content.sponsor_admin_allowed() then return false;end if;
 perform pg_advisory_xact_lock(6632481);
 return exists(select 1 from cb_portal_content.sponsor_media_reservations r where r.path=p_path and r.state='cleanup' and r.bound_at is null and r.cleanup_by=(auth.jwt()->>'sub')::uuid)
 and not exists(select 1 from cb_portal_content.sponsor_audit a where a.media_path=p_path)
 and not exists(select 1 from cb_portal_content.sponsors s where s.media_path=p_path);
end $$;
create function cb_portal_content.sponsor_media_valid(p_path text,p_type text) returns boolean language sql stable security definer set search_path='' as $$
 select p_path ~ '^assets/[0-9a-f-]{36}\.(png|jpg|jpeg|webp|mp4)$' and exists(
 select 1 from storage.objects o where o.bucket_id='cb-patrocinadores' and o.name=p_path and
 ((p_type='image' and p_path ~ '\.(png|jpg|jpeg|webp)$' and o.metadata->>'mimetype' in ('image/png','image/jpeg','image/webp')) or
  (p_type='video' and p_path ~ '\.mp4$' and o.metadata->>'mimetype'='video/mp4'))
 )
$$;
-- Operation-aware policies forbid signed upload/download URLs that outlive reservation/publish state.
-- Storage policies are limited to this new private bucket. No public access to drafts.
create policy cb_sponsor_read_published on storage.objects for select to anon,authenticated using(bucket_id='cb-patrocinadores' and storage.allow_any_operation(array['storage.object.get_authenticated','object.get_authenticated_info']) and cb_portal_content.sponsor_media_public(name));
create policy cb_sponsor_read_admin on storage.objects for select to authenticated using(bucket_id='cb-patrocinadores' and storage.allow_any_operation(array['storage.object.get_authenticated','object.get_authenticated_info','storage.object.delete_many']) and cb_portal_content.sponsor_admin_allowed());
create policy cb_sponsor_upload_admin on storage.objects for insert to authenticated with check(bucket_id='cb-patrocinadores' and storage.allow_only_operation('storage.object.upload') and cb_portal_content.sponsor_upload_allowed(name));
-- DELETE only via Storage API for explicitly selected, expired, never-bound orphans.
-- No UPDATE or delete of ever-bound resources; preserve original and publication audit.
create policy cb_sponsor_delete_orphan on storage.objects for delete to authenticated using(bucket_id='cb-patrocinadores' and storage.allow_only_operation('storage.object.delete_many') and cb_portal_content.sponsor_delete_allowed(name));

create function cb_portal_content.sponsor_live()
returns table(id uuid,name text,title text,summary text,href text,media_path text,media_type text,starts_at timestamptz,ends_at timestamptz,sort_order integer)
language sql stable security definer set search_path='' as $$
 select s.id,s.name,s.title,s.summary,s.href,s.media_path,s.media_type,s.starts_at,s.ends_at,s.sort_order
 from cb_portal_content.sponsors s where s.state='published' and s.starts_at<=now() and s.ends_at>now() order by s.sort_order,s.id limit 6
$$;
create function cb_portal_content.sponsor_admin_list()
returns setof cb_portal_content.sponsors language plpgsql stable security definer set search_path='' as $$
begin perform cb_chat_private.require_admin();return query select * from cb_portal_content.sponsors order by updated_at desc,id limit 100;end $$;
create function cb_portal_content.sponsor_save(p_id uuid,p_revision integer,p_name text,p_title text,p_summary text,p_href text,p_media_path text,p_media_type text,p_starts_at timestamptz,p_ends_at timestamptz,p_sort_order integer,p_rights_confirmed boolean,p_rights_reference text)
returns table(id uuid,revision integer,state text) language plpgsql security definer set search_path='' as $$
declare actor uuid; v cb_portal_content.sponsors%rowtype; action text;
begin
 perform pg_advisory_xact_lock(6632481);actor:=cb_chat_private.require_admin();
 if not cb_portal_content.sponsor_admin_allowed() then raise exception using errcode='42501',message='Verifica el segundo factor.';end if;
 if p_name is null or char_length(btrim(p_name)) not between 1 and 80 or p_title is null or char_length(btrim(p_title)) not between 1 and 100 or p_summary is null or char_length(btrim(p_summary)) not between 1 and 240 or p_href is null or char_length(p_href)>500 or p_href !~ '^https://([A-Za-z0-9-]+\.)+[A-Za-z]{2,63}([/?#][^[:space:]\\]*)?$' or p_href ~ '[[:cntrl:]@]' or p_href ~* '^https://([^/]+\.)?(localhost|local|internal)([/#?]|$)' or p_starts_at is null or p_ends_at is null or p_ends_at<=p_starts_at or p_ends_at<=now() or p_ends_at>now()+interval '365 days' or p_sort_order is null or p_sort_order not between 0 and 100 or not coalesce(cb_portal_content.sponsor_media_valid(p_media_path,p_media_type),false)
 then raise exception using errcode='22023',message='Datos, fechas, enlace HTTPS o recurso no autorizado.';end if;
 if p_rights_confirmed is distinct from true or p_rights_reference is null or char_length(btrim(p_rights_reference)) not between 8 and 240 or p_rights_reference ~ '[[:cntrl:]]'
 then raise exception using errcode='22023',message='Constancia de derechos requerida.';end if;
 if not exists(select 1 from cb_portal_content.sponsor_media_reservations r where r.path=p_media_path and ((r.state='reserved' and r.actor_id=actor and r.expires_at>now()) or (r.state='bound' and exists(select 1 from cb_portal_content.sponsors s where s.id=p_id and s.media_path=r.path)))) then
   raise exception using errcode='22023',message='Reserva de recurso no vigente o ajena.';end if;
 if p_id is null then
   if p_revision is not null then raise exception using errcode='22023',message='Revisión inválida.';end if;
   insert into cb_portal_content.sponsors(name,title,summary,href,media_path,media_type,starts_at,ends_at,sort_order,rights_reference,rights_confirmed_by)values(btrim(p_name),btrim(p_title),btrim(p_summary),p_href,p_media_path,p_media_type,p_starts_at,p_ends_at,p_sort_order,btrim(p_rights_reference),actor)returning * into v;action:='create';
 else
   select * into v from cb_portal_content.sponsors s where s.id=p_id for update;
   if not found or p_revision is null or p_revision<>v.revision or v.state<>'draft' then raise exception using errcode='40001',message='Solo se edita un borrador vigente.';end if;
   update cb_portal_content.sponsors s set name=btrim(p_name),title=btrim(p_title),summary=btrim(p_summary),href=p_href,media_path=p_media_path,media_type=p_media_type,starts_at=p_starts_at,ends_at=p_ends_at,sort_order=p_sort_order,rights_reference=btrim(p_rights_reference),rights_confirmed_by=actor,rights_confirmed_at=now(),revision=s.revision+1,updated_at=now()where s.id=p_id returning * into v;action:='edit';
 end if;
 update cb_portal_content.sponsor_media_reservations r set state='bound',bound_at=coalesce(r.bound_at,now()) where r.path=v.media_path;
 insert into cb_portal_content.sponsor_audit(sponsor_id,actor_id,action,revision,media_path,rights_reference,rights_confirmed_by,rights_confirmed_at)values(v.id,actor,action,v.revision,v.media_path,v.rights_reference,v.rights_confirmed_by,v.rights_confirmed_at);
 return query select v.id,v.revision,v.state;
end $$;
create function cb_portal_content.sponsor_transition(p_id uuid,p_revision integer,p_action text)
returns table(id uuid,revision integer,state text) language plpgsql security definer set search_path='' as $$
declare actor uuid; v cb_portal_content.sponsors%rowtype; n text;
begin
 perform pg_advisory_xact_lock(6632481);actor:=cb_chat_private.require_admin();
 if not cb_portal_content.sponsor_admin_allowed() then raise exception using errcode='42501',message='Verifica el segundo factor.';end if;
 select * into v from cb_portal_content.sponsors s where s.id=p_id for update;
 if not found or p_revision is null or v.revision<>p_revision then raise exception using errcode='40001',message='La revisión cambió.';end if;
 if p_action='approve' and v.state='draft' then n:='approved';
 elsif p_action='publish' and v.state in ('approved','paused') then n:='published';
 elsif p_action='pause' and v.state='published' then n:='paused';
 elsif p_action='draft' and v.state in ('approved','paused') then n:='draft';
 elsif p_action='archive' and v.state<>'archived' then n:='archived';
 else raise exception using errcode='22023',message='Transición no autorizada.';end if;
 if n in ('approved','published') and (v.ends_at<=now() or char_length(btrim(v.rights_reference))<8 or not exists(select 1 from cb_portal_content.sponsor_media_reservations r where r.path=v.media_path and r.state='bound') or not cb_portal_content.sponsor_media_valid(v.media_path,v.media_type)) then raise exception using errcode='22023',message='Recurso o fecha expirados.';end if;
 update cb_portal_content.sponsors s set state=n,revision=s.revision+1,updated_at=now()where s.id=p_id returning * into v;
 insert into cb_portal_content.sponsor_audit(sponsor_id,actor_id,action,revision,media_path,rights_reference,rights_confirmed_by,rights_confirmed_at)values(v.id,actor,p_action,v.revision,v.media_path,v.rights_reference,v.rights_confirmed_by,v.rights_confirmed_at);
 return query select v.id,v.revision,v.state;
end $$;

create function public.cb_sponsors_live() returns table(id uuid,name text,title text,summary text,href text,media_path text,media_type text,starts_at timestamptz,ends_at timestamptz,sort_order integer) language sql stable security invoker set search_path='' as $$select * from cb_portal_content.sponsor_live()$$;
create function public.cb_sponsors_admin_list() returns setof cb_portal_content.sponsors language sql stable security invoker set search_path='' as $$select * from cb_portal_content.sponsor_admin_list()$$;
create function public.cb_sponsors_save(p_id uuid,p_revision integer,p_name text,p_title text,p_summary text,p_href text,p_media_path text,p_media_type text,p_starts_at timestamptz,p_ends_at timestamptz,p_sort_order integer,p_rights_confirmed boolean,p_rights_reference text) returns table(id uuid,revision integer,state text) language sql security invoker set search_path='' as $$select * from cb_portal_content.sponsor_save(p_id,p_revision,p_name,p_title,p_summary,p_href,p_media_path,p_media_type,p_starts_at,p_ends_at,p_sort_order,p_rights_confirmed,p_rights_reference)$$;
create function public.cb_sponsors_transition(p_id uuid,p_revision integer,p_action text) returns table(id uuid,revision integer,state text) language sql security invoker set search_path='' as $$select * from cb_portal_content.sponsor_transition(p_id,p_revision,p_action)$$;
create function public.cb_sponsors_reserve(p_extension text) returns table(path text) language sql security invoker set search_path='' as $$select * from cb_portal_content.sponsor_reserve(p_extension)$$;
create function public.cb_sponsors_orphans() returns table(path text,created_at timestamptz,state text) language sql stable security invoker set search_path='' as $$select * from cb_portal_content.sponsor_orphans()$$;
create function public.cb_sponsors_cleanup(p_path text,p_action text) returns table(path text,state text) language sql security invoker set search_path='' as $$select * from cb_portal_content.sponsor_cleanup(p_path,p_action)$$;
revoke all on function cb_portal_content.sponsor_reserve(text),cb_portal_content.sponsor_orphans(),cb_portal_content.sponsor_cleanup(text,text),cb_portal_content.sponsor_delete_allowed(text),public.cb_sponsors_reserve(text),public.cb_sponsors_orphans(),public.cb_sponsors_cleanup(text,text) from public,anon,authenticated;
grant execute on function cb_portal_content.sponsor_reserve(text),cb_portal_content.sponsor_orphans(),cb_portal_content.sponsor_cleanup(text,text),cb_portal_content.sponsor_delete_allowed(text),public.cb_sponsors_reserve(text),public.cb_sponsors_orphans(),public.cb_sponsors_cleanup(text,text) to authenticated;
revoke all on function cb_portal_content.sponsor_admin_allowed(),cb_portal_content.sponsor_media_public(text),cb_portal_content.sponsor_upload_allowed(text),cb_portal_content.sponsor_media_valid(text,text),cb_portal_content.sponsor_live(),cb_portal_content.sponsor_admin_list(),cb_portal_content.sponsor_save(uuid,integer,text,text,text,text,text,text,timestamptz,timestamptz,integer,boolean,text),cb_portal_content.sponsor_transition(uuid,integer,text),public.cb_sponsors_live(),public.cb_sponsors_admin_list(),public.cb_sponsors_save(uuid,integer,text,text,text,text,text,text,timestamptz,timestamptz,integer,boolean,text),public.cb_sponsors_transition(uuid,integer,text) from public,anon,authenticated;
grant usage on schema cb_portal_content to anon,authenticated;
grant execute on function cb_portal_content.sponsor_live(),cb_portal_content.sponsor_media_public(text),public.cb_sponsors_live() to anon,authenticated;
grant execute on function cb_portal_content.sponsor_admin_allowed(),cb_portal_content.sponsor_upload_allowed(text),cb_portal_content.sponsor_admin_list(),cb_portal_content.sponsor_save(uuid,integer,text,text,text,text,text,text,timestamptz,timestamptz,integer,boolean,text),cb_portal_content.sponsor_transition(uuid,integer,text),public.cb_sponsors_admin_list(),public.cb_sponsors_save(uuid,integer,text,text,text,text,text,text,timestamptz,timestamptz,integer,boolean,text),public.cb_sponsors_transition(uuid,integer,text) to authenticated;
