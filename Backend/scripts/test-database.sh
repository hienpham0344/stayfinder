#!/usr/bin/env bash
set -euo pipefail
# Only a disposable local database with this exact name is accepted.
export PGHOST="${PGHOST:-127.0.0.1}"
export PGPORT="${PGPORT:-55439}"
export PGUSER="${PGUSER:-stayfinder_test}"
export PGDATABASE=stayfinder_test
case "$PGHOST" in 127.0.0.1|localhost) ;; *) echo 'Only local test PostgreSQL is permitted' >&2; exit 1;; esac
backend_root="$(cd "$(dirname "$0")/.." && pwd)"
if [ "$(psql -X -Atqc 'select current_database()')" != stayfinder_test ]; then exit 1; fi
if [ "$(psql -X -Atqc "select count(*) from information_schema.tables where table_schema='public' and table_type='BASE TABLE'")" = 0 ]; then
  python3 "$backend_root/scripts/migrate-database.py"
elif [ "$(psql -X -Atqc "select to_regclass('stayfinder_meta.schema_migrations') is not null")" = t ]; then
  python3 "$backend_root/scripts/migrate-database.py"  # idempotent; fails on checksum drift
else
  echo 'Test schema already exists without a migration ledger; leaving it untouched.'
fi
export STAYFINDER_TEST_DATABASE_URL="jdbc:postgresql://$PGHOST:$PGPORT/stayfinder_test"
export STAYFINDER_TEST_DATABASE_USER="$PGUSER"
export STAYFINDER_TEST_DATABASE_PASSWORD="${PGPASSWORD:-}"
cd "$backend_root"
VERIFY_MIGRATIONS=true bash ./mvnw -Dstayfinder.integration=true verify "$@"
