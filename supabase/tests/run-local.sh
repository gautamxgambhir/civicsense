#!/usr/bin/env bash
# Runs the migrations + RLS/RPC test suite against a throwaway local Postgres.
# Usage: PGPORT=54329 supabase/tests/run-local.sh
set -euo pipefail
cd "$(dirname "$0")/.."
PGHOST=${PGHOST:-localhost}
PGPORT=${PGPORT:-54329}
PGUSER=${PGUSER:-postgres}
DB=civicsense_test
export PGHOST PGPORT PGUSER

psql -q -d postgres -c "drop database if exists $DB" -c "create database $DB"
# roles are cluster-wide; ignore "already exists"
psql -q -d $DB -v ON_ERROR_STOP=0 -f tests/00_supabase_shim.sql 2>&1 | grep -v 'already exists' || true
for f in migrations/*.sql; do
  echo "== applying $f"
  psql -q -d $DB -v ON_ERROR_STOP=1 -f "$f"
done
echo "== running tests"
psql -q -d $DB -v ON_ERROR_STOP=1 -f tests/10_rls_and_rpc_tests.sql
echo "ALL DATABASE TESTS PASSED"
