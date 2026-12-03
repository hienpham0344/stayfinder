#!/usr/bin/env bash
set -euo pipefail

host="${PGHOST:-127.0.0.1}"
port="${PGPORT:-55438}"
role="${PGUSER:-stayfinder_demo}"
database=stayfinder_demo
if [[ "$host" != 127.0.0.1 && "$host" != localhost ]]; then
  echo 'Use a disposable PostgreSQL database on localhost.' >&2
  exit 1
fi

backend_root="$(cd "$(dirname "$0")/.." && pwd)"
psql_args=(-X -h "$host" -p "$port" -U "$role" -d "$database" -v ON_ERROR_STOP=1)
is_empty=$(psql "${psql_args[@]}" -Atqc "
  select current_database() = 'stayfinder_demo' and not exists (
    select from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
  )")
if [[ "$is_empty" != t ]]; then
  echo 'Expected an empty stayfinder_demo database. Existing state was left intact.' >&2
  exit 1
fi

PGHOST="$host" PGPORT="$port" PGUSER="$role" PGDATABASE="$database" \
  python3 "$backend_root/scripts/migrate-database.py"

psql "${psql_args[@]}" <<'SQL'
BEGIN;
INSERT INTO public.accommodation_type (id, name) VALUES
  ('a6d881d3-4cc8-49d6-83a3-4b107556a101', 'Hotel'),
  ('a6d881d3-4cc8-49d6-83a3-4b107556a102', 'Resort');
INSERT INTO public.room_type (id, name) VALUES
  ('a6d881d3-4cc8-49d6-83a3-4b107556a201', 'Standard'),
  ('a6d881d3-4cc8-49d6-83a3-4b107556a202', 'Deluxe');
INSERT INTO public.features (id, name) VALUES
  ('a6d881d3-4cc8-49d6-83a3-4b107556a301', 'Wi-Fi'),
  ('a6d881d3-4cc8-49d6-83a3-4b107556a302', 'Pool');
COMMIT;
SQL
