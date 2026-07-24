#!/usr/bin/env bash

set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
COMPOSE_FILE="$REPO_ROOT/docker-compose.prod.yml"
ENV_FILE="$REPO_ROOT/.env.production"

test -f "$COMPOSE_FILE"
test -f "$ENV_FILE"

docker compose \
  --project-directory "$REPO_ROOT" \
  -f "$COMPOSE_FILE" \
  --env-file "$ENV_FILE" \
  exec -T gateway nginx -t

docker compose \
  --project-directory "$REPO_ROOT" \
  -f "$COMPOSE_FILE" \
  --env-file "$ENV_FILE" \
  exec -T gateway nginx -s reload
