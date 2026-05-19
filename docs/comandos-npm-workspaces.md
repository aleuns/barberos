

Lifecycle scripts included in @barberia/api@0.1.0:
  pretest
    npm run build -w @barberia/shared && npm run prisma:generate
  prestart
    npm run prisma:generate
  test
    tsx --test src/**/*.test.ts
  start
    node dist/server.js


available via `npm run-script`:
  predev
    npm run build -w @barberia/shared && npm run prisma:generate
  prebuild
    npm run build -w @barberia/shared && npm run prisma:generate
  dev
    tsx watch src/server.ts
  build
    tsc -p tsconfig.json
  mercadopago:whoami
    tsx src/scripts/mercadopago-whoami.ts
  plan-prices:update
    tsx src/scripts/update-production-plan-prices.ts
  superadmin:promote
    tsx src/scripts/promote-superadmin.ts
  prisma:generate
    prisma generate
  prisma:push
    prisma db push
  seed
    node -e "console.error('Generic seed disabled. Use npm run seed:superadmin, npm run seed:demo or npm run seed:dev.'); process.exit(1)"
  seed:superadmin
    tsx prisma/seed-superadmin.ts
  seed:demo
    tsx prisma/seed-demo.ts
  seed:dev
    tsx prisma/seed-dev.ts
  seed:cleanup-legacy-domain
    tsx prisma/cleanup-legacy-seed-domain.ts


Scripts available in @barberia/web@0.1.0 via `npm run-script`:
  dev
    vite
  build
    tsc -b && vite build
  preview
    vite preview


Scripts available in @barberos/landing@0.1.0 via `npm run-script`:
  dev
    vite
  build
    tsc -b && vite build
  preview
    vite preview


Scripts available in @barberia/shared@0.1.0 via `npm run-script`:
  build
    tsc -p tsconfig.json


-------------------------------------------------------
Comandos útiles relacionados
-------------------------------------------------------

Build completo local
npm run build

Prisma local
npm run prisma:generate
npm run prisma:push

Tests API
npm run test -w @barberia/api

Dev local
npm run dev:api
npm run dev:web
npm run dev:landing
npm run dev:all



Después verificás:

```bash
ls -lh docs/comandos-npm-workspaces.md
cat docs/comandos-npm-workspaces.md

Y lo commiteás:

git add docs/comandos-npm-workspaces.md
git commit -m "Documenta comandos npm por workspace"
git push origin main



-------------------------------------------------------
PRODUCCION
-------------------------------------------------------


Entrar al repo en AWS
cd ~/apps/barber-manager
pwd
git status --short
1. Backup rápido antes de tocar producción
mkdir -p ~/apps/barber-manager-deploy-backup

cp .env.production ~/apps/barber-manager-deploy-backup/.env.production.$(date +%Y%m%d-%H%M) 2>/dev/null || true
cp docker-compose.prod.yml ~/apps/barber-manager-deploy-backup/docker-compose.prod.yml.$(date +%Y%m%d-%H%M) 2>/dev/null || true
cp nginx.prod.conf ~/apps/barber-manager-deploy-backup/nginx.prod.conf.$(date +%Y%m%d-%H%M) 2>/dev/null || true
2. Pull desde GitHub
git pull origin main

Si aparecen conflictos o archivos no trackeados, frená ahí.

3. Ver comandos disponibles en producción
docker compose -f docker-compose.prod.yml --env-file .env.production exec api npm run

docker compose -f docker-compose.prod.yml --env-file .env.production exec api npm run | grep seed

docker compose -f docker-compose.prod.yml --env-file .env.production exec \
  -e DEMO_PASSWORD='DemoSegura123!Aa' \
  api npm run seed:demo


    seed
        node -e "console.error('Generic seed disabled. Use npm run seed:superadmin, npm run seed:demo or npm run seed:dev.'); process.exit(1)"
    seed:superadmin
        tsx prisma/seed-superadmin.ts
    seed:demo
        tsx prisma/seed-demo.ts
    seed:dev
        tsx prisma/seed-dev.ts
    seed:cleanup-legacy-domain
        tsx prisma/cleanup-legacy-seed-domain.ts


docker compose -f docker-compose.prod.yml --env-file .env.production exec api npm run | grep plan

  plan-prices:update
    tsx src/scripts/update-production-plan-prices.ts


docker compose -f docker-compose.prod.yml --env-file .env.production exec api npm run | grep mercado

  mercadopago:whoami
    tsx src/scripts/mercadopago-whoami.ts

4. Actualizar precios en producción

Primero probá si existe el script:

docker compose -f docker-compose.prod.yml --env-file .env.production exec api npm run | grep plan

Si existe plan-prices:update, usá:

docker compose -f docker-compose.prod.yml --env-file .env.production run --rm \
  -v "$PWD/.env.production:/app/.env.production" \
  api npm run plan-prices:update -- \
  --professional-monthly 40000 \
  --professional-annual 420000 \
  --multi-branch-monthly 60000 \
  --multi-branch-annual 600000 \
  --target-env-file /app/.env.production

Verificar:

grep -E "PLAN_PROFESSIONAL|PLAN_MULTI_BRANCH|MERCADOPAGO_PROFESSIONAL_PRICE|MERCADOPAGO_MULTI_BRANCH_PRICE" .env.production
Alternativa directa si el script falla
sed -i 's|^PLAN_PROFESSIONAL_MONTHLY=.*|PLAN_PROFESSIONAL_MONTHLY=40000|' .env.production
sed -i 's|^PLAN_PROFESSIONAL_ANNUAL=.*|PLAN_PROFESSIONAL_ANNUAL=420000|' .env.production
sed -i 's|^PLAN_MULTI_BRANCH_MONTHLY=.*|PLAN_MULTI_BRANCH_MONTHLY=60000|' .env.production
sed -i 's|^PLAN_MULTI_BRANCH_ANNUAL=.*|PLAN_MULTI_BRANCH_ANNUAL=600000|' .env.production
sed -i 's|^MERCADOPAGO_PROFESSIONAL_PRICE=.*|MERCADOPAGO_PROFESSIONAL_PRICE=40000|' .env.production
sed -i 's|^MERCADOPAGO_MULTI_BRANCH_PRICE=.*|MERCADOPAGO_MULTI_BRANCH_PRICE=60000|' .env.production
5. Aplicar schema Prisma
docker compose -f docker-compose.prod.yml --env-file .env.production exec api npm run prisma:generate

docker compose -f docker-compose.prod.yml --env-file .env.production exec api npm run prisma:push
6. Crear / resetear superadmin en producción

El script pide:

ALLOW_PRODUCTION_SUPERADMIN_SEED=true
SUPERADMIN_PASSWORD=...
Opción visible
docker compose -f docker-compose.prod.yml --env-file .env.production exec \
  -e ALLOW_PRODUCTION_SUPERADMIN_SEED=true \
  -e SUPERADMIN_PASSWORD='TuClaveSuperAdmin123!Aa' \
  api npm run seed:superadmin
Opción segura, sin mostrar clave
read -s SUPERADMIN_PASSWORD

docker compose -f docker-compose.prod.yml --env-file .env.production exec \
  -e ALLOW_PRODUCTION_SUPERADMIN_SEED=true \
  -e SUPERADMIN_PASSWORD="$SUPERADMIN_PASSWORD" \
  api npm run seed:superadmin

unset SUPERADMIN_PASSWORD
7. Crear datos demo en producción
docker compose -f docker-compose.prod.yml --env-file .env.production exec \
  -e DEMO_PASSWORD='DemoSegura123!Aa' \
  api npm run seed:demo

Si pide autorización explícita:

docker compose -f docker-compose.prod.yml --env-file .env.production exec \
  -e ALLOW_PRODUCTION_DEMO_SEED=true \
  -e DEMO_PASSWORD='DemoSegura123!Aa' \
  api npm run seed:demo
8. Limpiar usuarios legacy seed.*
docker compose -f docker-compose.prod.yml --env-file .env.production exec api \
  npm run seed:cleanup-legacy-domain

Si pide autorización:

docker compose -f docker-compose.prod.yml --env-file .env.production exec \
  -e ALLOW_PRODUCTION_CLEANUP_SEED=true \
  api npm run seed:cleanup-legacy-domain
9. Build completo y levantar producción

Como cambiaste precios y posiblemente frontend/landing, reconstruí todo:

docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build

Ver estado:

docker compose -f docker-compose.prod.yml --env-file .env.production ps
10. Ver logs

Todos:

docker compose -f docker-compose.prod.yml --env-file .env.production logs -f --tail=120

Solo API:

docker compose -f docker-compose.prod.yml --env-file .env.production logs -f --tail=120 api

Solo landing:

docker compose -f docker-compose.prod.yml --env-file .env.production logs -f --tail=120 landing

Solo gateway:

docker compose -f docker-compose.prod.yml --env-file .env.production logs -f --tail=120 gateway
11. Validar URLs finales
curl -I http://barberos.fashion
curl -I https://barberos.fashion
curl -I https://www.barberos.fashion
curl -I https://app.barberos.fashion
curl -i https://app.barberos.fashion/health