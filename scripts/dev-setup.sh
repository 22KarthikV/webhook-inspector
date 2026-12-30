#!/usr/bin/env bash
# Gets a fresh cloud session ready to work. Safe to run more than once.
set -euo pipefail
cd "$(dirname "$0")/.."

[ -d node_modules ] || npm ci
[ -f .env ] || cp .env.example .env

service postgresql start
until pg_isready -q; do sleep 0.5; done

# Create the local user and database if they are missing. The password is fake and local only.
as_postgres() { runuser -u postgres -- psql -v ON_ERROR_STOP=1 -tA "$@"; }
[ "$(as_postgres -c "SELECT 1 FROM pg_roles WHERE rolname = 'webhook'")" = 1 ] ||
  as_postgres -c "CREATE ROLE webhook LOGIN PASSWORD 'webhook'"
[ "$(as_postgres -c "SELECT 1 FROM pg_database WHERE datname = 'webhook_inspector'")" = 1 ] ||
  as_postgres -c "CREATE DATABASE webhook_inspector OWNER webhook"

echo "Ready. Next: npm run migrate (from Phase 1), then npm run dev."
