# Recuperar infraestructura de producción sin exponer secretos

Estado: **VALIDACION**

Este procedimiento recupera desde el servidor los archivos productivos que hoy no están en Git. No copia `.env.production`, certificados ni volúmenes; tampoco inicia o modifica contenedores, ejecuta migraciones ni realiza despliegues. Sólo usa `docker compose config` para validar la definición.

## Alcance permitido

```text
.dockerignore
docker-compose.prod.yml
apps/api/Dockerfile
apps/web/Dockerfile
apps/landing/Dockerfile
apps/web/nginx.conf
apps/landing/nginx.conf
```

`nginx.prod.conf` ya está versionado. Sólo debe compararse; no se sobrescribe automáticamente.

## 1. Confirmar origen y reglas de ignore

```bash
set -Eeuo pipefail

repo="$HOME/apps/barber-manager"
cd "$repo"
git fetch origin
git status --short --branch
git rev-parse --short HEAD
git rev-parse --short origin/main

infra=(
  .dockerignore
  docker-compose.prod.yml
  apps/api/Dockerfile
  apps/web/Dockerfile
  apps/landing/Dockerfile
  apps/web/nginx.conf
  apps/landing/nginx.conf
)

for file in "${infra[@]}"; do
  test -f "$file" || { echo "STOP: falta $file"; exit 1; }
  test ! -L "$file" || { echo "STOP: $file es un enlace simbólico"; exit 1; }

  if git cat-file -e "origin/main:$file" 2>/dev/null; then
    echo "$file: ya está en origin/main"
  else
    echo "$file: ausente de origin/main"
  fi
done

git config --show-origin --get-all core.excludesFile || true
git check-ignore -v --no-index -- "${infra[@]}" || true
git status --short --ignored=matching --untracked-files=all -- "${infra[@]}"
```

`git check-ignore -v` identifica el archivo y patrón que los oculta. No modificar todavía `.git/info/exclude` ni el ignore global del servidor.

## 2. Crear una cuarentena temporal

```bash
recovery="$(mktemp -d /tmp/barberos-infra-recovery.XXXXXX)"
chmod 700 "$recovery"

cleanup_recovery() {
  if [[ -n "${recovery:-}" && "$recovery" == /tmp/barberos-infra-recovery.* && -d "$recovery" ]]; then
    rm -rf -- "$recovery"
  fi
}
trap cleanup_recovery EXIT

for file in "${infra[@]}"; do
  install -D -m 0600 -- "$repo/$file" "$recovery/$file"
done

find "$recovery" -type f -printf '%P\n' | sort
```

Verificar que no se copiaron archivos sensibles:

```bash
if find "$recovery" -type f \( \
  -name '.env*' -o -name '*.pem' -o -name '*.key' -o \
  -name '*.crt' -o -name '*.p12' \
\) | grep -q .; then
  echo "STOP: la cuarentena contiene un archivo sensible"
  exit 1
fi

secret_pattern='BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY|BEGIN CERTIFICATE|postgres(ql)?://[^$[:space:]]|AKIA[0-9A-Z]{16}|APP_USR-[A-Za-z0-9_-]{16,}|TEST-[A-Za-z0-9_-]{24,}'
assignment_pattern='(PASSWORD|PASSWD|SECRET|TOKEN|ACCESS_KEY|PRIVATE_KEY|DATABASE_URL|JWT_SECRET)[[:space:]]*[:=][[:space:]]*[^$<{[:space:]#]'

suspects="$(rg -l -i -e "$secret_pattern" -e "$assignment_pattern" "$recovery" || true)"
if test -n "$suspects"; then
  echo "STOP: revisar localmente estos archivos; no hacer stage"
  printf '%s\n' "$suspects"
  exit 1
fi

if rg -l -i '(^|[[:space:]])(COPY|ADD)[[:space:]].*(\.env|letsencrypt|privkey|fullchain)' "$recovery"; then
  echo "STOP: un Dockerfile intenta copiar secretos o certificados"
  exit 1
fi

if command -v gitleaks >/dev/null 2>&1; then
  gitleaks dir "$recovery" --redact
fi
```

Las rutas `/etc/letsencrypt/...` dentro de Nginx son referencias válidas. No deben aparecer contenidos PEM ni claves.

## 3. Preparar una rama y worktree limpios

```bash
cd "$repo"
stamp="$(date +%Y%m%d-%H%M%S)"
branch="infra/recuperar-produccion-$stamp"
worktree="$(mktemp -d /tmp/barberos-main.XXXXXX)"
git worktree add -b "$branch" "$worktree" origin/main

for file in "${infra[@]}"; do
  install -D -m 0644 -- "$recovery/$file" "$worktree/$file"
done

cleanup_recovery
recovery=""
trap - EXIT

if ! cmp -s "$repo/nginx.prod.conf" "$worktree/nginx.prod.conf"; then
  echo "STOP: nginx.prod.conf productivo difiere de origin/main"
  git diff --no-index --stat "$worktree/nginx.prod.conf" "$repo/nginx.prod.conf" || true
  exit 1
fi
```

## 4. Validar sin tocar contenedores ni datos

`config --quiet` valida Compose sin imprimir valores interpolados:

```bash
docker compose \
  --project-directory "$worktree" \
  -f "$worktree/docker-compose.prod.yml" \
  --env-file "$repo/.env.production" \
  config --quiet

services="$(docker compose \
  --project-directory "$worktree" \
  -f "$worktree/docker-compose.prod.yml" \
  --env-file "$repo/.env.production" \
  config --services)"

for required in postgres api web landing gateway; do
  printf '%s\n' "$services" | grep -qx "$required" || {
    echo "STOP: falta el servicio $required"
    exit 1
  }
done

for config in "$worktree/apps/web/nginx.conf" "$worktree/apps/landing/nginx.conf"; do
  rg -q 'try_files.*index\.html' "$config" || { echo "STOP: falta fallback SPA en $config"; exit 1; }
  rg -qi 'Cache-Control.*no-cache.*no-store.*must-revalidate' "$config" || { echo "STOP: falta no-cache HTML en $config"; exit 1; }
  rg -qi 'Cache-Control.*immutable' "$config" || { echo "STOP: falta cache inmutable de assets en $config"; exit 1; }
done

cd "$worktree"
git diff --check
git status --short --untracked-files=all
```

Si falla la política de cache, revisar el contenido real de ambos Nginx antes de hacer stage. No generar reemplazos a ciegas.

## 5. Stage restringido y revisión

No usar `git add .`, `git add -A` ni `git commit -a`.

```bash
cd "$worktree"
git add -- "${infra[@]}"

allowed='^(\.dockerignore|docker-compose\.prod\.yml|apps/api/Dockerfile|apps/web/Dockerfile|apps/landing/Dockerfile|apps/web/nginx\.conf|apps/landing/nginx\.conf)$'
unexpected="$(git diff --cached --name-only | grep -Ev "$allowed" || true)"

if test -n "$unexpected"; then
  echo "STOP: hay archivos staged fuera del alcance"
  printf '%s\n' "$unexpected"
  exit 1
fi

git diff --cached --check
git diff --cached --stat
```

Abrir un PR draft. No fusionar ni desplegar hasta revisar variables, volúmenes, `COPY`, healthchecks, cache y el montaje `/etc/letsencrypt:/etc/letsencrypt:ro`.

## Evidencia de recuperación 2026-07-24

- servidor confirmado mediante acceso SSH batch;
- siete archivos recuperados, sin symlinks;
- no se copiaron `.env.production`, certificados, volúmenes ni backups;
- escaneo de secretos correcto;
- `nginx.prod.conf` coincide byte a byte con `main`;
- se eliminó del Dockerfile API el arranque con `db push` y seed;
- Compose, Nginx, builds Docker y headers de cache correctos;
- pendiente fusionar y repetir desde clon limpio antes de desplegar.

## Acciones prohibidas durante la recuperación

- copiar `.env.production` o `/etc/letsencrypt`;
- ejecutar `docker compose up`, `down`, `restart` o migraciones;
- usar `git reset`, `git clean`, `stash pop` o reemplazar `main`;
- stagear archivos fuera de la lista permitida;
- imprimir `docker compose config` sin `--quiet` usando el entorno real.
