# Despliegue de producción

Estado: **HABILITADA**

La infraestructura fue fusionada mediante PR #8 como `main@d39c5f6` y validada desde un clon limpio de ese commit el 2026-07-24. El despliegue queda habilitado sujeto a completar todos los preflights, backup y validaciones de este procedimiento.

Última ejecución confirmada: 2026-07-25 sobre `main@486fe14`; backup válido, 59/59 migraciones, API healthy, tres `nginx -t` correctos y smoke público 14/14. El diff Prisma productivo conserva deliberadamente la tabla histórica `_backup_WhatsAppChannel_20260702`, fuera del modelo.

La recuperación original y su evidencia se registran en [recuperar-infra-produccion.md](./recuperar-infra-produccion.md).

## Reglas

- `.env.production` y `/etc/letsencrypt` permanecen fuera de Git.
- No usar `prisma db push`, seeds, `docker compose down -v` ni operaciones SQL destructivas.
- No desplegar con cambios tracked sin commit.
- Preservar cualquier diferencia local antes de alinear el checkout.
- Ejecutar siempre `docker compose config --quiet`; no imprimir la configuración interpolada.
- Hacer backup y `prisma migrate deploy` cuando existan cambios de esquema o cuentas activas.

## Variables operativas

```bash
repo="$HOME/apps/barber-manager"
compose="$repo/docker-compose.prod.yml"
env_file="$repo/.env.production"
```

## Dominios confirmados

La operación y la documentación deben asumir estos dominios reales ya vigentes:

- `turnogestor.com`: dominio madre y base del SaaS.
- `turnosalon.com`: vertical comercial de salón, peluquería, barbería, estética y belleza.
- `turnoconsulta.com`: vertical comercial de consultas profesionales, salud, rehabilitación y servicios con agenda consultiva.
- `barberos.fashion`: dominio legado, entrada histórica y redirect o vertical secundaria.

## 1. Preflight

```bash
set -Eeuo pipefail
cd "$repo"

test -f "$compose"
test -f "$env_file"
git fetch origin
git status --short --branch
git rev-parse --short HEAD
git rev-parse --short origin/main

current_branch="$(git branch --show-current)"
test "$current_branch" = "main" || {
  echo "STOP: la rama activa es $current_branch; debe ser main" >&2
  exit 1
}

git diff --quiet || {
  echo "STOP: hay cambios tracked sin stage" >&2
  exit 1
}

git diff --cached --quiet || {
  echo "STOP: hay cambios tracked staged" >&2
  exit 1
}

git merge-base --is-ancestor HEAD origin/main || {
  echo "STOP: main local contiene commits no publicados o diverge de origin/main" >&2
  exit 1
}

docker compose \
  --project-directory "$repo" \
  -f "$compose" \
  --env-file "$env_file" \
  config --quiet

bash -n scripts/backup-postgres.sh
bash -n scripts/smoke-public-domains.sh
```

Detenerse si existen cambios tracked o si la rama local diverge. No resolver una divergencia con `reset` sin preservar primero el estado en una rama o stash identificable.

## 2. Backup previo

El script carga `.env.production` antes de comprobar `BACKUP_MANUAL_RUN_ENABLED`. Por eso un prefijo inline como `BACKUP_MANUAL_RUN_ENABLED=true bash ...` puede ser reemplazado por el valor del archivo y no es un override confiable.

Cuando corresponda proteger datos reales, habilitar temporalmente `BACKUP_MANUAL_RUN_ENABLED=true` en `.env.production` mediante el procedimiento seguro de operación. Verificar el valor sin imprimir el entorno y ejecutar:

```bash
(
  set -a
  source "$env_file"
  set +a
  test "${BACKUP_MANUAL_RUN_ENABLED:-false}" = "true"
) || {
  echo "STOP: BACKUP_MANUAL_RUN_ENABLED no está habilitado en .env.production" >&2
  exit 1
}

bash scripts/backup-postgres.sh --manual
```

Confirmar archivo, tamaño mayor a cero y checksum antes de seguir. Después de la ventana aprobada, volver a deshabilitar la ejecución manual.

## 3. Alinear código

Sólo con el checkout limpio y revisado:

```bash
git pull --ff-only origin main
git rev-parse --short HEAD
test "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" || {
  echo "STOP: HEAD no coincide exactamente con origin/main" >&2
  exit 1
}
```

## 4. Build

```bash
docker compose \
  --project-directory "$repo" \
  -f "$compose" \
  --env-file "$env_file" \
  build api web landing gateway
```

## 5. Migraciones

Ejecutar únicamente migraciones versionadas:

```bash
expected_migrations="$(
  find "$repo/apps/api/prisma/migrations" \
    -mindepth 2 -maxdepth 2 -type f -name migration.sql |
    wc -l
)"

image_migrations="$(
  docker compose \
    --project-directory "$repo" \
    -f "$compose" \
    --env-file "$env_file" \
    run --rm api \
    sh -c 'find prisma/migrations -mindepth 2 -maxdepth 2 -type f -name migration.sql | wc -l'
)"

test "$expected_migrations" -gt 0
test "$image_migrations" -eq "$expected_migrations" || {
  echo "STOP: la imagen contiene $image_migrations migraciones y Git contiene $expected_migrations" >&2
  exit 1
}

docker compose \
  --project-directory "$repo" \
  -f "$compose" \
  --env-file "$env_file" \
  run --rm api \
  npx prisma migrate deploy
```

Si el cambio no contiene migraciones, comprobar igualmente `prisma migrate status` antes de decidir omitir este paso.

## 6. Levantar servicios

```bash
docker compose \
  --project-directory "$repo" \
  -f "$compose" \
  --env-file "$env_file" \
  up -d api web landing gateway

docker compose \
  --project-directory "$repo" \
  -f "$compose" \
  --env-file "$env_file" \
  ps
```

No recrear PostgreSQL salvo que el cambio aprobado lo requiera explícitamente.

## 7. Validación

```bash
for service in gateway web landing; do
  docker compose \
    --project-directory "$repo" \
    -f "$compose" \
    --env-file "$env_file" \
    exec -T "$service" nginx -t
done

bash scripts/smoke-public-domains.sh
```

El smoke comprueba:

- TurnoGestor, TurnoSalón y TurnoConsulta;
- `robots.txt` y `sitemap.xml` de cada sitio;
- health de la API;
- redirecciones de apex, www, app y API de Barberos.Fashion.

Limitación deliberada: el shell smoke sólo recibe el `index.html` estático compartido, cuya metadata base corresponde a TurnoGestor. La landing asigna `data-marketing-site` y actualiza título y canonical por dominio después de ejecutar JavaScript. Por eso la identidad runtime debe validarse con navegador:

- `turnogestor.com`: `data-marketing-site="main"` y canonical `https://turnogestor.com/`;
- `turnosalon.com`: `data-marketing-site="salon"` y canonical `https://turnosalon.com/`;
- `turnoconsulta.com`: `data-marketing-site="consulta"` y canonical `https://turnoconsulta.com/`.

No agregar aserciones de marca/canonical al curl contra el HTML base: producirían falsos positivos para TurnoGestor o falsos negativos para las verticales.

Si el cambio toca dominios, SEO o infraestructura pública, complementar esta validación con el checklist documental de `docs/landing-publica-dominios.md`: DNS, TLS, Nginx, variables, Mercado Pago, Meta, WhatsApp, emails, Search Console y Pixel deben referenciar únicamente estos dominios confirmados o dejar explícito cuando un caso pertenece al legado `barberos.fashion`.

## 8. TLS

Los certificados se montan desde el host en modo de solo lectura. Verificar renovación sin copiar material al repositorio:

```bash
sudo certbot certificates
sudo systemctl is-enabled certbot.timer
sudo systemctl is-active certbot.timer
```

Ejecutar `sudo certbot renew --dry-run` sólo como operación de mantenimiento aprobada.

### Renovación webroot sin detener Nginx

El gateway publica `/.well-known/acme-challenge/` desde `/var/www/certbot`, montado en modo de sólo lectura. Los certificados productivos deben usar `webroot`; no usar `standalone` porque el gateway ocupa el puerto 80, ni `manual` sin hooks porque no es renovable por el timer.

Preparación única del host:

```bash
sudo install -d -m 755 /var/www/certbot/.well-known/acme-challenge

docker compose \
  --project-directory "$repo" \
  -f "$compose" \
  --env-file "$env_file" \
  up -d gateway
```

Antes de solicitar certificados, crear un challenge temporal y exigir `200` sin seguir redirecciones en todos los SAN. Un `301` es un fallo aunque el destino final responda:

```bash
challenge_name="turnogestor-acme-preflight"
challenge_path="/var/www/certbot/.well-known/acme-challenge/$challenge_name"
trap 'sudo rm -f -- "$challenge_path"' EXIT
printf '%s' 'turnogestor-acme-ok' | sudo tee "$challenge_path" >/dev/null

for domain in \
  turnogestor.com www.turnogestor.com app.turnogestor.com api.turnogestor.com \
  turnosalon.com www.turnosalon.com \
  turnoconsulta.com www.turnoconsulta.com \
  barberos.fashion www.barberos.fashion app.barberos.fashion api.barberos.fashion
do
  response="$(curl --silent --show-error \
    --output - \
    --write-out $'\n%{http_code}' \
    "http://$domain/.well-known/acme-challenge/$challenge_name")"
  status="${response##*$'\n'}"
  body="${response%$'\n'*}"
  test "$status" = "200"
  test "$body" = "turnogestor-acme-ok"
done

sudo rm -f -- "$challenge_path"
trap - EXIT
```

Barberos.Fashion no necesita wildcard: Nginx sólo atiende apex, `www`, `app` y `api`. Reemitir con esos SAN exactos:

```bash
sudo certbot certonly \
  --webroot \
  --webroot-path /var/www/certbot \
  --cert-name barberos.fashion \
  --force-renewal \
  --non-interactive \
  --deploy-hook "$repo/scripts/reload-production-gateway.sh" \
  -d barberos.fashion \
  -d www.barberos.fashion \
  -d app.barberos.fashion \
  -d api.barberos.fashion
```

Reconfigurar TurnoGestor y sus verticales con el mismo método:

```bash
sudo certbot certonly \
  --webroot \
  --webroot-path /var/www/certbot \
  --cert-name turnogestor.com \
  --force-renewal \
  --non-interactive \
  --deploy-hook "$repo/scripts/reload-production-gateway.sh" \
  -d turnogestor.com \
  -d www.turnogestor.com \
  -d app.turnogestor.com \
  -d api.turnogestor.com \
  -d turnosalon.com \
  -d www.turnosalon.com \
  -d turnoconsulta.com \
  -d www.turnoconsulta.com
```

Después, comprobar que ambas renovaciones guardaron `authenticator = webroot`, que el deploy hook está presente y repetir:

```bash
sudo certbot renew --dry-run --no-random-sleep-on-renew
```

## Criterios para levantar el bloqueo

- todos los archivos de infraestructura necesarios existen en Git;
- un clon limpio valida Compose y construye las tres aplicaciones;
- `nginx -t` pasa para gateway, web y landing;
- HTML devuelve `no-cache` y assets versionados cache inmutable;
- no existen secretos o certificados tracked;
- el smoke completo finaliza con código 0;
- el procedimiento fue ensayado sin depender de archivos excluidos del servidor.
