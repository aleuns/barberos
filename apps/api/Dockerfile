FROM node:22-alpine AS build

WORKDIR /app

COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY apps/landing/package.json apps/landing/package.json
COPY apps/mobile/package.json apps/mobile/package.json
COPY packages/api-client/package.json packages/api-client/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/ui-foundation/package.json packages/ui-foundation/package.json

RUN npm ci

COPY packages/shared packages/shared
COPY apps/api apps/api

RUN npm run build -w @barberos/shared
RUN npm run prisma:generate -w @barberos/api
RUN npm run build -w @barberos/api

FROM node:22-alpine AS runtime

WORKDIR /app
ENV NODE_ENV=production

# SHA inyectado en deploy (G2): expuesto por GET /version para pinning multi-servicio.
ARG APP_SHA
ENV APP_SHA=$APP_SHA

COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
COPY apps/landing/package.json apps/landing/package.json
COPY apps/mobile/package.json apps/mobile/package.json
COPY packages/api-client/package.json packages/api-client/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/ui-foundation/package.json packages/ui-foundation/package.json

# Prisma CLI se conserva para `prisma migrate deploy`; la imagen nunca ejecuta
# db push ni seeds durante el arranque.
RUN npm ci

COPY --from=build /app/node_modules/.prisma node_modules/.prisma
COPY --from=build /app/packages/shared/dist packages/shared/dist
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/api/prisma apps/api/prisma

# El build debe fallar si `.dockerignore` u otro cambio deja directorios de
# migración sin su SQL versionado.
RUN for migration_dir in apps/api/prisma/migrations/*/; do \
      test -f "${migration_dir}migration.sql"; \
    done

WORKDIR /app/apps/api

EXPOSE 4000

CMD ["node", "dist/server.js"]
