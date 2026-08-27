# Adapter barberos-v1 (G2)

Adapter real de deploy de Barberos/TurnoGestor. Vive **acá (Barberos)**, no en
ai-dev-control. El core genérico del deploy-agent (G1, en ai-dev-control) lo resuelve
por `(adapterId='barberos-v1', adapterVersion='1.0.0')` y llama `run(ctx)`.

## Contrato con el core (G1)

- `barberosV1Adapter().run(ctx)` → `{ ok, errorKind: 'CODE'|'INFRA', error }`. Hace
  **build → migrate → up** (nunca health/smoke: eso es `barberosServiceCheck`).
- `barberosServiceCheck().verify(requestedCommitSha, declaredServices)` →
  `{ ok, reason, healthcheck }`. Inspecciona el runtime sin reconstruir.

Los comandos concretos (`docker compose build`, `npm run db:migrate:deploy`,
`docker compose up -d`, `curl`) están acá. El Control Plane **nunca** envía comandos.

## Pinning de SHA multi-servicio (API/Web/Landing)

El SHA se **inyecta durante build** (no se infiere del checkout del host):

1. Build: `docker compose build --build-arg APP_SHA=<sha>`.
2. Cada Dockerfile propaga el arg a una variable de entorno (`ENV APP_SHA=<sha>`); en
   los servicios estáticos (Web/Landing/Vite) se propaga como `VITE_APP_SHA=<sha>` en
   tiempo de build.
3. Cada servicio expone un **version endpoint** que devuelve ese SHA:
   - API (Fastify): `GET /version` → `{ sha: process.env.APP_SHA }`.
   - Web / Landing (Vite): `public/version.json` generado en build con
     `{ "sha": "$APP_SHA" }` (o una ruta `/version` que lo lee).

`deployParams.services` declara `versionEndpoint` por servicio (p. ej.
`http://api/version`), y `barberosServiceCheck` verifica que **todos** reporten
exactamente `requestedCommitSha`.

## Prohibido

`prisma db push`, seeds, `docker compose down -v`, SQL destructivo, rollback
automático de schema. Migraciones **expand-contract / backward-compatible**.
