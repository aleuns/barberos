#!/bin/sh
set -eu

ROOT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)

if [ -z "${DATABASE_URL:-}" ] && [ -f "$ROOT_DIR/.env" ]; then
  set -a
  . "$ROOT_DIR/.env"
  set +a
fi

if [ -z "${DATABASE_URL:-}" ]; then
  echo "Falta DATABASE_URL. Exportala en la terminal o definila en .env." >&2
  exit 1
fi

PSQL_DATABASE_URL=${DATABASE_URL%%\?*}

psql "$PSQL_DATABASE_URL" <<'SQL'
BEGIN;
DELETE FROM "Usuario"
WHERE email IN (
  'aleuns@gmail.com',
  'iacontentfactorybahia@gmail.com',
  'test@test.com'
);
COMMIT;
SQL