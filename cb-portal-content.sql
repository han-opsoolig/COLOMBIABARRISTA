-- Contenido editorial Colombia Barrista. Migración candidata, no aplicar en producción sin QA independiente.
-- Requiere la puerta de administración existente cb_chat_private.require_admin(). No crea roles ni altera autenticación.
create schema if not exists cb_portal_content;
revoke all on schema cb_portal_content from public, anon, authenticated;
create table cb_portal_content.entries (
 id uuid primary key default gen_random_uuid(),
 category text not null check(category in ('carousel','noticias','memoria','agenda','emprendimientos','participacion','redes')),
 title text not null check(char_length(title) between 1 and 100),
 summary text not null check(char_length(summary) between 1 and 1200),
 link_key text not null check(link_key in ('none','game','stadium','cards','radio','social','memory','community','agenda','news','entrepreneurship','participation','legal','ecosystem','networks','youtube','instagram','tiktok','facebook')),
 media_key text not null check(media_key in ('none','game','stadium','hincha','console','identity')),
 state text not null default 'draft' check(state in ('draft','approved','published','archived')),
 publish_at timestamptz,
 revision integer not null default 1 check(revision>0),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 check((state='published' and publish_at is not null) or state<>'published')
);
create index cb_portal_content_live on cb_portal_content.entries(category,publish_at desc) where state='published';
create table cb_portal_content.audit (
 id bigint generated always as identity primary key,
 entry_id uuid not null references cb_portal_content.entries(id), actor_id uuid not null,
 action text not null check(action in ('create','edit','approve','publish','archive')), revision integer not null,
 occurred_at timestamptz not null default now()
);
alter table cb_portal_content.entries enable row level security;
alter table cb_portal_content.audit enable row level security;
revoke all on table cb_portal_content.entries,cb_portal_content.audit from public, anon, authenticated;
revoke all on sequence cb_portal_content.audit_id_seq from public, anon, authenticated;

-- All privileged operations reuse the server-verified existing admin gate; require step-up for publication.
create function cb_portal_content.public_list()
returns table(id uuid,category text,title text,summary text,link_key text,media_key text,publish_at timestamptz)
language sql stable security definer set search_path='' as $$
 select e.id,e.category,e.title,e.summary,e.link_key,e.media_key,e.publish_at
 from cb_portal_content.entries e where e.state='published' and e.publish_at<=now()
 order by e.publish_at desc,e.id limit 100
$$;
create function cb_portal_content.admin_list()
returns table(id uuid,category text,title text,summary text,link_key text,media_key text,state text,publish_at timestamptz,revision integer,updated_at timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
 perform cb_chat_private.require_admin();
 return query select e.id,e.category,e.title,e.summary,e.link_key,e.media_key,e.state,e.publish_at,e.revision,e.updated_at from cb_portal_content.entries e order by e.updated_at desc,e.id limit 200;
end $$;
create function cb_portal_content.admin_save(p_id uuid,p_revision integer,p_category text,p_title text,p_summary text,p_link_key text,p_media_key text)
returns table(id uuid,revision integer,state text)
language plpgsql security definer set search_path='' as $$
declare actor uuid; v cb_portal_content.entries%rowtype; act text;
begin
 perform pg_advisory_xact_lock(6632481); -- same role-change lock as existing staff management; do not retain a stale grant.
 actor:=cb_chat_private.require_admin();
 if p_category is null or p_category not in ('carousel','noticias','memoria','agenda','emprendimientos','participacion','redes') or p_title is null or char_length(btrim(p_title)) not between 1 and 100 or p_summary is null or char_length(btrim(p_summary)) not between 1 and 1200 or p_link_key is null or p_link_key not in ('none','game','stadium','cards','radio','social','memory','community','agenda','news','entrepreneurship','participation','legal','ecosystem','networks','youtube','instagram','tiktok','facebook') or p_media_key is null or p_media_key not in ('none','game','stadium','hincha','console','identity') then raise exception using errcode='22023',message='Contenido fuera de los campos autorizados.';end if;
 if p_id is null then
  if p_revision is not null then raise exception using errcode='22023',message='Revisión inválida.';end if;
  insert into cb_portal_content.entries(category,title,summary,link_key,media_key) values(p_category,btrim(p_title),btrim(p_summary),p_link_key,p_media_key) returning * into v; act:='create';
 else
  select * into v from cb_portal_content.entries e where e.id=p_id for update;
  if not found or v.revision<>p_revision or p_revision is null or v.state<>'draft' then raise exception using errcode='40001',message='Solo puedes editar un borrador vigente; vuelve a consultarlo.';end if;
  update cb_portal_content.entries e set category=p_category,title=btrim(p_title),summary=btrim(p_summary),link_key=p_link_key,media_key=p_media_key,revision=e.revision+1,updated_at=now() where e.id=p_id returning * into v; act:='edit';
 end if;
 insert into cb_portal_content.audit(entry_id,actor_id,action,revision) values(v.id,actor,act,v.revision);
 return query select v.id,v.revision,v.state;
end $$;
create function cb_portal_content.admin_transition(p_id uuid,p_revision integer,p_action text,p_publish_at timestamptz default null)
returns table(id uuid,revision integer,state text,publish_at timestamptz)
language plpgsql security definer set search_path='' as $$
declare actor uuid; v cb_portal_content.entries%rowtype; next_state text; next_time timestamptz;
begin
 perform pg_advisory_xact_lock(6632481);
 actor:=cb_chat_private.require_admin();
 if coalesce(auth.jwt()->>'aal','')<>'aal2' then raise exception using errcode='42501',message='Verifica el segundo factor de tu cuenta administrativa.';end if;
 select * into v from cb_portal_content.entries e where e.id=p_id for update;
 if not found or p_revision is null or v.revision<>p_revision then raise exception using errcode='40001',message='La versión cambió; vuelve a consultar.';end if;
 if p_action='approve' and v.state='draft' and p_publish_at is null then next_state:='approved';next_time:=null;
 elsif p_action='publish' and v.state='approved' then next_state:='published'; next_time:=coalesce(p_publish_at,now());if next_time>now()+interval '365 days' then raise exception using errcode='22023',message='Fecha de publicación fuera de rango.';end if;
 elsif p_action='archive' and v.state in ('draft','approved','published') and p_publish_at is null then next_state:='archived';next_time:=v.publish_at;
 else raise exception using errcode='22023',message='Transición no permitida.';end if;
 update cb_portal_content.entries e set state=next_state,publish_at=next_time,revision=e.revision+1,updated_at=now() where e.id=p_id returning * into v;
 insert into cb_portal_content.audit(entry_id,actor_id,action,revision) values(v.id,actor,p_action,v.revision);
 return query select v.id,v.revision,v.state,v.publish_at;
end $$;
revoke all on function cb_portal_content.public_list(),cb_portal_content.admin_list(),cb_portal_content.admin_save(uuid,integer,text,text,text,text,text),cb_portal_content.admin_transition(uuid,integer,text,timestamptz) from public, anon, authenticated;
-- Expose only narrow invoker RPC wrappers; underlying definer functions are private and re-check authority.
create function public.cb_portal_content_public() returns table(id uuid,category text,title text,summary text,link_key text,media_key text,publish_at timestamptz)
language sql stable security invoker set search_path='' as $$ select * from cb_portal_content.public_list() $$;
create function public.cb_portal_content_admin_list() returns table(id uuid,category text,title text,summary text,link_key text,media_key text,state text,publish_at timestamptz,revision integer,updated_at timestamptz)
language sql stable security invoker set search_path='' as $$ select * from cb_portal_content.admin_list() $$;
create function public.cb_portal_content_admin_save(p_id uuid,p_revision integer,p_category text,p_title text,p_summary text,p_link_key text,p_media_key text)
returns table(id uuid,revision integer,state text) language sql security invoker set search_path='' as $$ select * from cb_portal_content.admin_save(p_id,p_revision,p_category,p_title,p_summary,p_link_key,p_media_key) $$;
create function public.cb_portal_content_admin_transition(p_id uuid,p_revision integer,p_action text,p_publish_at timestamptz default null)
returns table(id uuid,revision integer,state text,publish_at timestamptz) language sql security invoker set search_path='' as $$ select * from cb_portal_content.admin_transition(p_id,p_revision,p_action,p_publish_at) $$;
revoke all on function public.cb_portal_content_public(), public.cb_portal_content_admin_list(), public.cb_portal_content_admin_save(uuid,integer,text,text,text,text,text), public.cb_portal_content_admin_transition(uuid,integer,text,timestamptz) from public, anon, authenticated;
grant usage on schema cb_portal_content to anon, authenticated;
grant execute on function cb_portal_content.public_list(),public.cb_portal_content_public() to anon,authenticated;
grant execute on function cb_portal_content.admin_list(),cb_portal_content.admin_save(uuid,integer,text,text,text,text,text),cb_portal_content.admin_transition(uuid,integer,text,timestamptz),public.cb_portal_content_admin_list(),public.cb_portal_content_admin_save(uuid,integer,text,text,text,text,text),public.cb_portal_content_admin_transition(uuid,integer,text,timestamptz) to authenticated;
