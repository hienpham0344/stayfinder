#!/usr/bin/env python3
"""Zero-dependency PostgreSQL migration runner (uses the psql client only).

Everything runs in ONE psql session: advisory lock -> bootstrap
stayfinder_meta.schema_migrations -> per migration: fail on checksum drift of an
already-applied file, otherwise apply pending files in order and record them.

Connection comes from the standard PG* environment variables (PGHOST, PGPORT,
PGUSER, PGDATABASE, PGPASSWORD). Set PSQL_CMD to override the client, e.g.
PSQL_CMD="docker exec -i my-pg psql -U stayfinder_test -d stayfinder_test".
"""
import argparse
import hashlib
import os
from pathlib import Path
import re
import shlex
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = Path(os.environ.get("MIGRATIONS_DIR", ROOT / "db" / "migrations"))
MANIFEST = Path(os.environ.get("MIGRATIONS_MANIFEST", ROOT / "src" / "main" / "resources" / "db" / "migrations.sha256"))
LOCK_KEY = 7368279453  # arbitrary constant: "stayfinder migrations"
NAME = re.compile(r"^(\d{3})_[a-z0-9_]+\.sql$")


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def load_manifest():
    entries = {}
    for line in MANIFEST.read_text().splitlines():
        if line.strip() and not line.startswith("#"):
            digest, name = line.split(None, 1)
            entries[name.strip().lstrip("*")] = digest
    return entries


def discover():
    files = sorted(p for p in MIGRATIONS.glob("*.sql") if NAME.match(p.name))
    manifest = load_manifest()
    for p in files:
        expected = manifest.get(p.name)
        if expected is None:
            raise SystemExit("Migration %s is missing from %s" % (p.name, MANIFEST))
        if expected != sha256(p):
            raise SystemExit("Checksum drift: %s differs from migrations.sha256" % p.name)
    missing = set(manifest) - {p.name for p in files}
    if missing:
        raise SystemExit("Manifest lists missing files: " + ", ".join(sorted(missing)))
    return files


def build_script(files, record_only):
    out = ["\\set ON_ERROR_STOP on", "SELECT pg_advisory_lock(%d);" % LOCK_KEY,
           "CREATE SCHEMA IF NOT EXISTS stayfinder_meta;",
           "CREATE TABLE IF NOT EXISTS stayfinder_meta.schema_migrations ("
           "version text PRIMARY KEY, filename text NOT NULL, sha256 text NOT NULL, "
           "applied_at timestamptz NOT NULL DEFAULT now());"]
    for p in files:
        version, digest = p.name[:3], sha256(p)
        out += [
            "SELECT NOT EXISTS (SELECT 1 FROM stayfinder_meta.schema_migrations WHERE version='%s') AS is_pending, "
            "EXISTS (SELECT 1 FROM stayfinder_meta.schema_migrations WHERE version='%s' AND sha256<>'%s') AS is_drift \\gset"
            % (version, version, digest),
            "\\if :is_drift",
            "DO $$ BEGIN RAISE EXCEPTION 'Checksum drift in applied migration %s'; END $$;" % p.name,
            "\\endif",
            "\\if :is_pending",
            "\\echo Applying %s" % p.name,
        ]
        if not record_only:
            out.append("\\i %s" % shlex.quote(str(p)))
        out += ["INSERT INTO stayfinder_meta.schema_migrations(version, filename, sha256) VALUES ('%s','%s','%s');"
                % (version, p.name, digest), "\\endif"]
    out.append("SELECT pg_advisory_unlock(%d);" % LOCK_KEY)
    return "\n".join(out) + "\n"


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--record-only", action="store_true",
                    help="Record pending migrations as applied WITHOUT running them (adopt a database already migrated by hand)")
    ap.add_argument("--dry-run", action="store_true", help="Validate files and print the SQL script only")
    args = ap.parse_args()
    files = discover()
    script = build_script(files, args.record_only)
    if args.dry_run:
        print(script)
        return 0
    cmd = shlex.split(os.environ.get("PSQL_CMD", "psql")) + ["-X", "-w", "-q", "-v", "ON_ERROR_STOP=1"]
    local_file = os.environ.get("PSQL_CMD") is None or os.environ.get("PSQL_LOCAL_FILES") == "1"
    if not local_file:
        # Remote client (e.g. docker exec): inline the files instead of \i
        script = re.sub(r"^\\i (.+)$", lambda m: Path(shlex.split(m.group(1))[0]).read_text(), script, flags=re.M)
    result = subprocess.run(cmd, input=script, text=True)
    return result.returncode


if __name__ == "__main__":
    sys.exit(main())
