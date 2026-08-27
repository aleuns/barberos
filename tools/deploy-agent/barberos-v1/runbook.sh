#!/usr/bin/env bash
# Runbook barberos-v1 (G2) — referencia del deploy de Barberos/TurnoGestor.
# NO ejecutar sin revisión: es la referencia concreta que el adapter invoca vía Node.
# El SHA se inyecta en build y el smoke lo verifica contra los version endpoints.
set -euo pipefail

SHA="${1:?uso: runbook.sh <requestedCommitSha>}"
BRANCH="${DEPLOY_REMOTE_BRANCH:-main}"

# 0. preflight: repo limpio (sin cambios tracked). Nunca reset --hard / clean / --force.
if [ -n "$(git status --porcelain)" ]; then
  echo "ERROR: working tree dirty" >&2; exit 2   # INFRA
fi

git fetch origin
# 1. verificar que el SHA existe y es alcanzable desde la rama remota.
git cat-file -e "${SHA}^{commit}" || { echo "ERROR: SHA inexistente" >&2; exit 3; }  # CODE
git merge-base --is-ancestor "${SHA}" "origin/${BRANCH}" || { echo "ERROR: SHA no alcanzable" >&2; exit 3; }  # CODE

# 2. checkout exacto (nunca HEAD de la rama).
git checkout --detach "${SHA}"

# 3. build con SHA inyectado (API/Web/Landing lo exponen vía version endpoint).
docker compose build --build-arg "APP_SHA=${SHA}"

# 4. migraciones versionadas (expand-contract; nunca prisma db push / down -v / SQL destructivo).
npm run db:migrate:deploy   # prisma migrate deploy

# 5. up de servicios.
docker compose up -d

# 6. smoke + runtime SHA de todos los servicios declarados.
curl -fsS "http://api/version" | grep -q "${SHA}"
curl -fsS "http://web/version"  | grep -q "${SHA}"
curl -fsS "http://landing/version" | grep -q "${SHA}"

echo "DEPLOYED ${SHA}"
