#!/usr/bin/env bash
set -euo pipefail
# Disposable test database runner. Blocks non-local PostgreSQL hosts unless
# STAYFINDER_ALLOW_REMOTE_TEST_DB=true is explicitly set.

allow_remote="${STAYFINDER_ALLOW_REMOTE_TEST_DB:-false}"
export PGHOST="${PGHOST:-127.0.0.1}"
export PGPORT="${PGPORT:-55439}"
export PGUSER="${PGUSER:-stayfinder_test}"
export PGDATABASE=stayfinder_test

is_local_host() {
  local host="${1:-}"
  case "$host" in
    127.0.0.1|localhost|::1|"[::1]"|/*) return 0 ;;
    *) return 1 ;;
  esac
}

extract_url_host_and_db() {
  python3 - "$1" <<'PY'
import sys
from urllib.parse import urlparse

raw = (sys.argv[1] or "").strip()
if raw.startswith("jdbc:"):
    raw = raw[len("jdbc:"):]
parsed = urlparse(raw)
db_name = (parsed.path or "").lstrip("/").split("/", 1)[0]
print(f"{parsed.hostname or ''}|{db_name}")
PY
}

if [ -n "${STAYFINDER_TEST_DATABASE_URL:-}" ]; then
  IFS='|' read -r supplied_host supplied_db <<<"$(extract_url_host_and_db "$STAYFINDER_TEST_DATABASE_URL")"
  if [ "$supplied_db" != "stayfinder_test" ]; then
    echo "Refusing STAYFINDER_TEST_DATABASE_URL targeting database '${supplied_db:-<empty>}' (must be 'stayfinder_test')." >&2
    exit 1
  fi
fi

if [ "$allow_remote" != "true" ]; then
  unset PGSERVICE PGSERVICEFILE
  if [ -n "${PGHOSTADDR:-}" ] && ! is_local_host "$PGHOSTADDR"; then
    echo "Refusing non-local PGHOSTADDR='$PGHOSTADDR' (set STAYFINDER_ALLOW_REMOTE_TEST_DB=true to override)." >&2
    exit 1
  fi
  if ! is_local_host "$PGHOST"; then
    echo "Refusing non-local PGHOST='$PGHOST' (only localhost/127.0.0.1/::1/local socket allowed unless STAYFINDER_ALLOW_REMOTE_TEST_DB=true)." >&2
    exit 1
  fi
  for url_var in STAYFINDER_TEST_DATABASE_URL DATABASE_URL SPRING_DATASOURCE_URL; do
    url_val="${!url_var:-}"
    if [ -n "$url_val" ]; then
      IFS='|' read -r url_host _ <<<"$(extract_url_host_and_db "$url_val")"
      if [ -n "$url_host" ] && ! is_local_host "$url_host"; then
        echo "Refusing non-local $url_var host '$url_host' (set STAYFINDER_ALLOW_REMOTE_TEST_DB=true to override)." >&2
        exit 1
      fi
    fi
  done
fi

backend_root="$(cd "$(dirname "$0")/.." && pwd)"
if [ "$(psql -X -Atqc 'select current_database()')" != stayfinder_test ]; then exit 1; fi
if [ "$(psql -X -Atqc "select count(*) from information_schema.tables where table_schema='public' and table_type='BASE TABLE'")" = 0 ]; then
  python3 "$backend_root/scripts/migrate-database.py"
elif [ "$(psql -X -Atqc "select to_regclass('stayfinder_meta.schema_migrations') is not null")" = t ]; then
  python3 "$backend_root/scripts/migrate-database.py"  # idempotent; fails on checksum drift
else
  echo 'Test schema already exists without a migration ledger; leaving it untouched.'
fi

jdbc_host="$PGHOST"
case "$jdbc_host" in
  ::1) jdbc_host="[::1]" ;;
  /*) jdbc_host="127.0.0.1" ;;
esac
unset SPRING_DATASOURCE_URL DATABASE_URL
export STAYFINDER_TEST_DATABASE_URL="jdbc:postgresql://$jdbc_host:$PGPORT/stayfinder_test"
export STAYFINDER_TEST_DATABASE_USER="$PGUSER"
export STAYFINDER_TEST_DATABASE_PASSWORD="${PGPASSWORD:-}"
cd "$backend_root"
VERIFY_MIGRATIONS=true bash ./mvnw -Dstayfinder.integration=true verify "$@"
