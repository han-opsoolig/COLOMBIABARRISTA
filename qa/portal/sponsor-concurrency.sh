#!/usr/bin/env bash
# Ephemeral isolated PostgreSQL; no connection to Supabase or production.
set -euo pipefail
PG_BIN="$(pg_config --bindir)"
WORK_DIR="$(mktemp -d)"
export PGHOST="$WORK_DIR" PGPORT=55432 PGUSER=cbqa PGDATABASE=postgres
trap '"$PG_BIN/pg_ctl" -D "$WORK_DIR/db" -m fast stop >/dev/null 2>&1 || true; rm -rf "$WORK_DIR"' EXIT
"$PG_BIN/initdb" -D "$WORK_DIR/db" -U cbqa -A trust >/dev/null
"$PG_BIN/pg_ctl" -D "$WORK_DIR/db" -o "-h '' -k $WORK_DIR -p $PGPORT" -l "$WORK_DIR/postgres.log" -w start >/dev/null
psql -X -v ON_ERROR_STOP=1 <<'SQL'
create role anon;create role authenticated;create schema auth;create schema cb_chat_private;create schema storage;
create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
create function cb_chat_private.require_admin() returns uuid language plpgsql stable as $$declare u uuid:=nullif(auth.jwt()->>'sub','')::uuid;begin if u is distinct from '11111111-1111-4111-8111-111111111111'::uuid then raise exception using errcode='42501';end if;return u;end$$;
create function storage.allow_only_operation(p text) returns boolean language sql stable as $$select coalesce(nullif(current_setting('cb.qa.storage_operation',true),''),p)=p$$;
create function storage.allow_any_operation(p text[]) returns boolean language sql stable as $$select coalesce(nullif(current_setting('cb.qa.storage_operation',true),''),p[1])=any(p)$$;
create table storage.objects(bucket_id text,name text, metadata jsonb,primary key(bucket_id,name));alter table storage.objects enable row level security;
grant usage on schema storage to anon,authenticated;grant select,insert,delete on storage.objects to anon,authenticated;
SQL
psql -X -v ON_ERROR_STOP=1 -f ../../cb-patrocinadores.sql >/dev/null
# Each invocation is an independent database session. At most 40 can reserve.
cat >"$WORK_DIR/request.sql" <<'SQL'
select set_config('request.jwt.claims','{"sub":"11111111-1111-4111-8111-111111111111","aal":"aal2"}',false);
set role authenticated;
select * from public.cb_sponsors_reserve('webp');
SQL
pids=()
for i in $(seq 1 50); do
  (if psql -X -v ON_ERROR_STOP=1 -f "$WORK_DIR/request.sql" >"$WORK_DIR/result-$i" 2>&1; then echo PASS >>"$WORK_DIR/result-$i"; else echo REJECTED >>"$WORK_DIR/result-$i"; fi) &
  pids+=("$!")
done
for pid in "${pids[@]}"; do wait "$pid"; done
passes=$(grep -l '^PASS$' "$WORK_DIR"/result-* | wc -l)
rejects=$(grep -l '^REJECTED$' "$WORK_DIR"/result-* | wc -l)
test "$passes" -eq 40
test "$rejects" -eq 10
test "$(grep -l 'Cuota de recursos agotada' "$WORK_DIR"/result-* | wc -l)" -eq 10
test "$(psql -XAt -c "select count(*)||':'||count(distinct slot) from cb_portal_content.sponsor_media_reservations where state<>'released'")" = "40:40"
echo "PASS PostgreSQL: 50 sesiones independientes; 40 reservas únicas, 10 rechazos por cuota."
