#!/usr/bin/env bash

set -Eeuo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

if [[ -f "$REPO_ROOT/.env.production" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "$REPO_ROOT/.env.production"
  set +a
elif [[ -f "$REPO_ROOT/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "$REPO_ROOT/.env"
  set +a
fi

BACKUP_DIR="${BACKUP_DIR:-/home/ubuntu/backups/barber-manager}"
BACKUP_ALLOWED_ROOT="${BACKUP_ALLOWED_ROOT:-/home/ubuntu/backups}"
BACKUP_RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
BACKUP_MIN_KEEP="${BACKUP_MIN_KEEP:-3}"
BACKUP_DATABASE_NAME="${BACKUP_DATABASE_NAME:-barberia_manager}"
BACKUP_DATABASE_USER="${BACKUP_DATABASE_USER:-barberia}"
BACKUP_MANUAL_RUN_ENABLED="${BACKUP_MANUAL_RUN_ENABLED:-false}"
BACKUP_CRON_ENABLED="${BACKUP_CRON_ENABLED:-true}"
BACKUP_DOCKER_COMPOSE_FILE="${BACKUP_DOCKER_COMPOSE_FILE:-$REPO_ROOT/docker-compose.prod.yml}"
BACKUP_ENV_FILE="${BACKUP_ENV_FILE:-$REPO_ROOT/.env.production}"
BACKUP_POSTGRES_SERVICE="${BACKUP_POSTGRES_SERVICE:-postgres}"

RUN_MODE="cron"
if [[ "${1:-}" == "--manual" ]]; then
  RUN_MODE="manual"
fi

log() {
  printf '[%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"
}

fail() {
  log "ERROR: $*"
  exit 1
}

record_backup_run() {
  local status="$1"
  local started_at="$2"
  local finished_at="$3"
  local destination="$4"
  local size_bytes="$5"
  local checksum="$6"
  local error_message="$7"
  local retention_deleted="$8"

  if ! command -v npx >/dev/null 2>&1; then
    log "WARN: npx no disponible; se omite registro en BackupRun"
    return 0
  fi

  if [[ ! -f "$REPO_ROOT/apps/api/src/scripts/register-backup-run.ts" ]]; then
    log "WARN: register-backup-run.ts no encontrado; se omite registro en DB"
    return 0
  fi

  set +e
  npx tsx "$REPO_ROOT/apps/api/src/scripts/register-backup-run.ts" \
    --status "$status" \
    --mode "$RUN_MODE" \
    --started-at "$started_at" \
    --finished-at "$finished_at" \
    --destination "$destination" \
    --size-bytes "$size_bytes" \
    --checksum "$checksum" \
    --error-message "$error_message" \
    --retention-deleted "$retention_deleted" >/dev/null 2>&1
  local recorder_exit=$?
  set -e

  if [[ $recorder_exit -ne 0 ]]; then
    log "WARN: no se pudo registrar BackupRun en la base"
  fi
}

validate_backup_dir() {
  local allowed_root_real
  local backup_dir_real

  if [[ -z "$BACKUP_ALLOWED_ROOT" || "$BACKUP_ALLOWED_ROOT" != /* || "$BACKUP_ALLOWED_ROOT" == "/" ]]; then
    fail "BACKUP_ALLOWED_ROOT invalido. Debe ser una carpeta absoluta distinta de /."
  fi

  if [[ -z "$BACKUP_DIR" || "$BACKUP_DIR" != /* || "$BACKUP_DIR" == "/" ]]; then
    fail "BACKUP_DIR invalido. Debe ser una carpeta absoluta y segura."
  fi

  allowed_root_real="$(realpath -m -- "$BACKUP_ALLOWED_ROOT")" ||
    fail "No se pudo resolver BACKUP_ALLOWED_ROOT"
  backup_dir_real="$(realpath -m -- "$BACKUP_DIR")" ||
    fail "No se pudo resolver BACKUP_DIR"

  case "$backup_dir_real" in
    "$allowed_root_real"/*) ;;
    *) fail "BACKUP_DIR debe estar contenido en BACKUP_ALLOWED_ROOT" ;;
  esac

  BACKUP_ALLOWED_ROOT="$allowed_root_real"
  BACKUP_DIR="$backup_dir_real"
}

apply_retention() {
  local deleted=0
  local cutoff_epoch
  cutoff_epoch="$(date -d "-${BACKUP_RETENTION_DAYS} days" +%s)"

  validate_backup_dir

  mapfile -t backup_files < <(find "$BACKUP_DIR" -maxdepth 1 -type f -name 'backup-*.sql.gz' -printf '%f\n' | sort -r)

  if [[ ${#backup_files[@]} -le BACKUP_MIN_KEEP ]]; then
    printf '%s' "$deleted"
    return 0
  fi

  for index in "${!backup_files[@]}"; do
    local file_name="${backup_files[$index]}"
    local full_path="$BACKUP_DIR/$file_name"
    local modified_epoch

    if [[ $index -lt BACKUP_MIN_KEEP ]]; then
      continue
    fi

    modified_epoch="$(stat -c %Y "$full_path")"
    if [[ $modified_epoch -ge $cutoff_epoch ]]; then
      continue
    fi

    rm -- "$full_path"
    deleted=$((deleted + 1))
    log "Retencion aplicada: eliminado $full_path" >&2
  done

  printf '%s' "$deleted"
}

if [[ "$RUN_MODE" == "manual" && "$BACKUP_MANUAL_RUN_ENABLED" != "true" ]]; then
  fail "BACKUP_MANUAL_RUN_ENABLED=false. La ejecucion manual esta deshabilitada."
fi

if [[ "$RUN_MODE" == "cron" && "$BACKUP_CRON_ENABLED" != "true" ]]; then
  log "BACKUP_CRON_ENABLED=false. No se ejecuta el backup nocturno."
  exit 0
fi

validate_backup_dir

mkdir -p "$BACKUP_DIR"

if [[ -L "$BACKUP_DIR" ]]; then
  fail "BACKUP_DIR no puede ser un enlace simbolico"
fi

if [[ ! -d "$BACKUP_DIR" ]]; then
  fail "No se pudo crear BACKUP_DIR=$BACKUP_DIR"
fi

timestamp="$(date '+%Y%m%d-%H%M%S')"
backup_file="backup-${timestamp}.sql.gz"
backup_path="$BACKUP_DIR/$backup_file"
temp_path="$backup_path.tmp"
started_at="$(date --iso-8601=seconds)"

log "Iniciando backup PostgreSQL ($RUN_MODE)"
log "Destino: $backup_path"

set +e
docker compose -f "$BACKUP_DOCKER_COMPOSE_FILE" --env-file "$BACKUP_ENV_FILE" exec -T "$BACKUP_POSTGRES_SERVICE" \
  pg_dump -U "$BACKUP_DATABASE_USER" "$BACKUP_DATABASE_NAME" | gzip > "$temp_path"
command_exit=$?
set -e

if [[ $command_exit -ne 0 ]]; then
  rm -f -- "$temp_path"
  finished_at="$(date --iso-8601=seconds)"
  record_backup_run "FAILED" "$started_at" "$finished_at" "$backup_path" "0" "" "pg_dump o gzip fallaron" "0"
  fail "Fallo el comando de backup"
fi

if [[ ! -f "$temp_path" ]]; then
  finished_at="$(date --iso-8601=seconds)"
  record_backup_run "FAILED" "$started_at" "$finished_at" "$backup_path" "0" "" "No se genero el archivo temporal del backup" "0"
  fail "No se genero el archivo temporal del backup"
fi

file_size="$(stat -c%s "$temp_path")"
if [[ "$file_size" -le 0 ]]; then
  rm -f -- "$temp_path"
  finished_at="$(date --iso-8601=seconds)"
  record_backup_run "FAILED" "$started_at" "$finished_at" "$backup_path" "0" "" "El backup generado tiene tamano cero" "0"
  fail "El backup generado tiene tamano cero"
fi

if ! gzip -t "$temp_path"; then
  rm -f -- "$temp_path"
  finished_at="$(date --iso-8601=seconds)"
  record_backup_run "FAILED" "$started_at" "$finished_at" "$backup_path" "0" "" "El backup generado no es un gzip valido" "0"
  fail "El backup generado no es un gzip valido"
fi

mv -- "$temp_path" "$backup_path"
checksum="$(sha256sum "$backup_path" | awk '{print $1}')"
deleted_count="$(apply_retention)"
finished_at="$(date --iso-8601=seconds)"

record_backup_run "SUCCESS" "$started_at" "$finished_at" "$backup_path" "$file_size" "$checksum" "" "$deleted_count"

log "Backup completado: $backup_path"
log "Tamano final: $file_size bytes"
log "Checksum SHA256: $checksum"
log "Archivos eliminados por retencion: $deleted_count"
exit 0