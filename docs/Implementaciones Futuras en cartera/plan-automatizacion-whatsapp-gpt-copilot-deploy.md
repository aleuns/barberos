# Plan futuro: automatización de flujo de trabajo con WhatsApp, GPT, Copilot y Deploy Seguro

Fecha: 2026-06-04  
Proyecto: Barberos.Fashion / Barber Manager  
Estado: Propuesta para implementación futura  
Alcance: Automatización interna para creación de tareas, validación, revisión y despliegue controlado.

---

## 1. Objetivo

Implementar un flujo interno donde el usuario pueda iniciar tareas técnicas desde WhatsApp y que el sistema las transforme en acciones controladas dentro del repositorio, integrando:

- WhatsApp como canal de entrada y notificación.
- GPT como normalizador funcional y asistente de revisión.
- Copilot como agente de implementación dentro del repositorio.
- GitHub Issues / Pull Requests como unidad de trabajo trazable.
- GitHub Actions como capa de validación y deploy.
- Aprobaciones explícitas para staging y producción.

La meta no es convertir WhatsApp en una terminal remota, sino en un control seguro para orquestar trabajo técnico con auditoría.

---

## 2. Principio de arquitectura

```text
WhatsApp
  -> Automation Bot
  -> GPT normaliza intención
  -> GitHub Issue / PR
  -> Copilot inspecciona repo e implementa
  -> GitHub Actions valida
  -> Deploy staging / producción con aprobación
  -> WhatsApp informa resultado
```

### Regla principal

WhatsApp nunca debe ejecutar comandos directos en producción. Toda operación peligrosa debe pasar por:

1. workflow versionado,
2. logs trazables,
3. permisos mínimos,
4. doble confirmación,
5. auditoría persistente.

---

## 3. Roles de cada componente

| Componente | Rol |
|---|---|
| WhatsApp | Canal de entrada, comandos rápidos y alertas |
| Automation Bot | Valida identidad, interpreta comandos, llama APIs |
| GPT | Ordena intención, genera briefing, resume logs y revisa resultados |
| Copilot | Inspecciona código real, propone plan, implementa y abre PR |
| GitHub Issues | Backlog técnico auditable |
| GitHub Pull Requests | Unidad de cambio revisable |
| GitHub Actions | Validación, build, tests, deploy y rollback controlado |
| Usuario | Decide alcance y aprueba producción |

---

## 4. Alcance del MVP

### Incluido en primera versión

- Recibir mensajes desde WhatsApp.
- Autorizar sólo números permitidos.
- Crear issues en GitHub desde comandos WhatsApp.
- Generar prompts estructurados para Copilot.
- Disparar validaciones de PR.
- Consultar estado de workflows.
- Notificar por WhatsApp cuando una validación termina.
- Deploy a staging con comando explícito.
- Deploy a producción con doble confirmación.

### Excluido de primera versión

- Ejecución SSH directa desde WhatsApp.
- Deploy automático a producción sin aprobación.
- Merge automático a `main`.
- Borrado de usuarios, cuentas o datos productivos.
- Edición de `.env` o secretos desde WhatsApp.
- Ejecución de `prisma db push` en producción.
- Acceso libre a logs con información sensible.

---

## 5. Nuevo servicio propuesto

Crear una app interna dentro del monorepo:

```text
apps/automation-bot
```

### Stack sugerido

```text
Node.js
Fastify
TypeScript
Prisma opcional o reutilización del cliente Prisma existente
GitHub REST API / Octokit
WhatsApp Cloud API
OpenAI API opcional
```

### Responsabilidades

- Exponer webhook de WhatsApp.
- Verificar token de Meta.
- Validar firma / origen cuando aplique.
- Validar número autorizado.
- Parsear comandos.
- Crear issues y comentarios en GitHub.
- Disparar workflows.
- Guardar auditoría.
- Enviar respuestas por WhatsApp.

---

## 6. Endpoints sugeridos

```text
GET  /api/automation/whatsapp/webhook
POST /api/automation/whatsapp/webhook
POST /api/automation/github/webhook
GET  /api/automation/commands/:id
POST /api/automation/commands/:id/approve
POST /api/automation/commands/:id/cancel
```

### Webhook WhatsApp

- `GET`: verificación inicial de Meta.
- `POST`: recepción de mensajes entrantes.

### Webhook GitHub

Opcional, para recibir eventos de:

- issue creado,
- PR abierto,
- workflow completado,
- deploy exitoso,
- deploy fallido.

---

## 7. Variables de entorno

```env
# WhatsApp / Meta
WHATSAPP_VERIFY_TOKEN=
WHATSAPP_ACCESS_TOKEN=
WHATSAPP_PHONE_NUMBER_ID=
WHATSAPP_ALLOWED_NUMBERS=+549XXXXXXXXXX,+549YYYYYYYYYY

# GitHub
GITHUB_TOKEN=
GITHUB_REPO_OWNER=
GITHUB_REPO_NAME=
GITHUB_DEFAULT_BRANCH=main

# OpenAI opcional
OPENAI_API_KEY=
AUTOMATION_GPT_MODEL=gpt-5.4-mini

# Seguridad interna
AUTOMATION_COMMAND_SECRET=
AUTOMATION_PRODUCTION_CONFIRMATION_ENABLED=true
AUTOMATION_REQUIRE_APPROVAL_FOR_PROD=true
AUTOMATION_REQUIRE_APPROVAL_FOR_DB_MIGRATIONS=true

# URLs
AUTOMATION_PUBLIC_BASE_URL=https://api.barberos.fashion
APP_PUBLIC_URL=https://app.barberos.fashion
```

---

## 8. Modelos de datos sugeridos

### AutomationCommand

Registra cada instrucción recibida.

```prisma
model AutomationCommand {
  id              String   @id @default(cuid())
  source          String
  sourceMessageId String?
  fromNumber      String
  command         String
  rawText         String
  normalizedText  String?
  status          String
  riskLevel       String
  githubIssueUrl  String?
  githubPrUrl     String?
  workflowRunUrl  String?
  requiresApproval Boolean @default(false)
  approvedAt      DateTime?
  approvedBy      String?
  rejectedAt      DateTime?
  resultSummary   String?
  errorMessage     String?
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt
}
```

### AutomationApproval

Registra confirmaciones sensibles.

```prisma
model AutomationApproval {
  id              String   @id @default(cuid())
  commandId       String
  approvalType    String
  expectedPhrase  String
  receivedPhrase  String?
  status          String
  requestedAt     DateTime @default(now())
  respondedAt     DateTime?
  expiresAt       DateTime
}
```

### AutomationAuditLog

Auditoría técnica.

```prisma
model AutomationAuditLog {
  id          String   @id @default(cuid())
  actor       String
  action      String
  entityType  String
  entityId    String?
  metadataJson Json?
  createdAt   DateTime @default(now())
}
```

---

## 9. Comandos WhatsApp del MVP

### Crear tarea

```text
/tarea mejorar pantalla mobile de ventas
```

Resultado esperado:

- GPT genera intención funcional limpia.
- Bot crea issue en GitHub.
- Issue incluye restricciones, validaciones y criterio de aceptación.

---

### Pedir trabajo para Copilot

```text
/copilot arreglar el flujo de referidos para que vaya al selector de planes
```

Issue sugerido:

```text
Objetivo funcional:
...

Restricciones:
- No asumir archivos.
- Primero inspeccionar el repo.
- No tocar Mercado Pago ni Rebill salvo que sea necesario.
- Mantener Argentina-only.
- Mantener enfoque mobile-first.
- Ejecutar validaciones focales.

Criterios de aceptación:
...
```

---

### Validar PR

```text
/validar pr 42
```

Acción:

- Dispara workflow `validate-pr.yml` o consulta su estado.
- Devuelve resumen por WhatsApp.

---

### Deploy staging

```text
/deploy staging pr 42
```

Acción:

- Verifica checks verdes.
- Dispara workflow `deploy-staging.yml`.
- Devuelve URL y healthcheck.

---

### Deploy producción

```text
/deploy prod pr 42
```

Respuesta obligatoria:

```text
Para confirmar escribí exactamente:
CONFIRMO DEPLOY PROD PR 42
```

Sólo después de recibir la frase exacta:

- dispara workflow `deploy-production.yml`,
- ejecuta backup,
- aplica migraciones,
- despliega,
- valida healthchecks,
- informa resultado.

---

### Estado

```text
/estado
/estado pr 42
/estado deploy
```

Devuelve:

- PRs abiertos,
- workflows corriendo,
- último deploy,
- errores recientes.

---

### Logs

```text
/logs deploy ultimo
/logs pr 42
```

Regla:

- Resumir logs.
- No enviar secretos.
- Enmascarar tokens, emails sensibles o claves.

---

### Cancelar

```text
/cancelar comando 123
```

Cancela comandos pendientes o aprobaciones no usadas.

---

## 10. Clasificación de riesgo de comandos

| Riesgo | Ejemplos | Acción permitida |
|---|---|---|
| Bajo | crear issue, consultar estado | ejecutar directo |
| Medio | validar PR, comentar PR, resumir logs | ejecutar directo con auditoría |
| Alto | deploy staging, correr migraciones staging | confirmación simple |
| Crítico | deploy producción, migraciones prod, rollback prod | doble confirmación + workflow protegido |
| Prohibido | borrar DB, editar secretos, SSH libre | rechazar |

---

## 11. GitHub Actions requeridas

Crear o ajustar:

```text
.github/workflows/validate-pr.yml
.github/workflows/deploy-staging.yml
.github/workflows/deploy-production.yml
.github/workflows/rollback-production.yml
```

---

## 12. Workflow de validación PR

Validaciones mínimas:

```bash
npm run build -w @barberos/shared
npm run build -w @barberos/api
npm run build -w @barberos/web
npm run build -w @barberos/landing
npm run test -w @barberos/api
```

Validaciones focales recomendadas según archivos tocados:

| Área tocada | Validación focal |
|---|---|
| payments / Mercado Pago | `payments.recurring.test.ts` |
| Rebill | `payments.rebill-subscriptions.test.ts` |
| referidos | tests de referrals |
| public booking | tests de public booking |
| web mobile | typecheck + build web |
| Prisma | `prisma migrate status` + revisión de migraciones |

Regla del proyecto:

- Preferir validaciones focales primero.
- Luego build del workspace afectado.
- Suites amplias sólo si el alcance lo justifica.

---

## 13. Workflow deploy staging

Pasos sugeridos:

1. Descargar branch o PR merge commit.
2. Instalar dependencias.
3. Build.
4. Ejecutar migraciones contra staging.
5. Levantar servicios staging.
6. Healthcheck API.
7. Healthcheck web.
8. Healthcheck landing.
9. Notificar resultado.

---

## 14. Workflow deploy producción

Producción requiere GitHub Environment protegido.

Pasos:

```bash
cd ~/apps/barber-manager

# 1. Backup
mkdir -p ~/backups/barber-manager

docker compose -f docker-compose.prod.yml --env-file .env.production exec -T postgres \
  pg_dump -U barberia barberia_manager \
  > ~/backups/barber-manager/backup-predeploy-$(date +%Y%m%d-%H%M).sql

# 2. Pull
git pull origin main

# 3. Build
docker compose -f docker-compose.prod.yml --env-file .env.production build

# 4. Migraciones
docker compose -f docker-compose.prod.yml --env-file .env.production run --rm api \
  npx prisma migrate deploy

# 5. Levantar servicios
docker compose -f docker-compose.prod.yml --env-file .env.production up -d

# 6. Healthchecks
curl -f https://api.barberos.fashion/health
curl -f https://app.barberos.fashion
curl -f https://barberos.fashion
```

Reglas:

- No usar `prisma db push` en producción.
- No hacer deploy si los checks del PR no están verdes.
- No hacer deploy si no se pudo generar backup.
- No hacer deploy si hay migraciones fallidas pendientes.

---

## 15. Prompt base para Copilot

El bot debe crear issues con esta estructura:

```markdown
## Objetivo funcional

[Explicar el cambio en lenguaje de producto]

## Contexto del proyecto

- Proyecto: Barberos.Fashion / Barber Manager.
- Mantener Argentina-only en la web comercial.
- Mercado Pago es provider SaaS default para AR.
- Rebill queda preservado para pruebas/futuro.
- Diseño mobile-first en nuevas UX.
- No tocar producción ni secretos.

## Instrucciones para Copilot

1. No asumir archivos.
2. Primero inspeccionar el repo y listar archivos reales involucrados.
3. Proponer plan breve antes de modificar.
4. Implementar el cambio mínimo seguro.
5. Agregar o ajustar tests focales.
6. Ejecutar validaciones focales.
7. Dejar resumen de cambios, riesgos y comandos ejecutados.

## Restricciones

- No tocar Mercado Pago/Rebill salvo que el cambio lo requiera.
- No introducir hardcode irreversible de Argentina.
- No cambiar provider selection sin tests.
- No usar `prisma db push` para producción.
- No modificar `.env` ni secretos.

## Criterios de aceptación

- [criterio 1]
- [criterio 2]
- [criterio 3]

## Validaciones esperadas

- [tests focales]
- [build workspace]
- [otros checks]
```

---

## 16. Rol de GPT en el flujo

GPT participa en tres momentos:

### Antes

Convierte una idea informal de WhatsApp en una intención funcional clara.

### Durante

Ayuda a resumir errores, logs y resultados de validación.

### Después

Revisa si el PR respeta el alcance funcional y genera checklist de deploy.

GPT no debe inventar archivos del repo si no inspeccionó el código real. La instrucción base para Copilot debe ser siempre:

```text
No asumas archivos. Primero inspeccioná el repo.
```

---

## 17. Seguridad mínima obligatoria

### Autorización por número

Sólo aceptar comandos de números definidos en:

```env
WHATSAPP_ALLOWED_NUMBERS
```

### Doble confirmación

Obligatoria para:

- deploy producción,
- rollback producción,
- migraciones producción,
- operaciones sobre cuentas productivas,
- cualquier acción destructiva.

### Frase exacta

Ejemplo:

```text
CONFIRMO DEPLOY PROD PR 42
```

### Expiración

Toda aprobación crítica debe expirar, por ejemplo en 10 minutos.

### Auditoría

Guardar:

- quién pidió,
- desde qué número,
- qué comando,
- qué se ejecutó,
- qué workflow se disparó,
- resultado,
- timestamps.

### Sanitización de logs

Nunca enviar por WhatsApp:

- tokens,
- access tokens Mercado Pago,
- secrets Rebill,
- claves SMTP,
- JWTs,
- claves privadas,
- dumps completos,
- datos personales innecesarios.

---

## 18. Integración con notificaciones internas futuras

El sistema ya tiene concepto de notificaciones in-app. A futuro, el Automation Bot puede generar también eventos internos para Superadmin:

- `AUTOMATION_COMMAND_CREATED`
- `AUTOMATION_WORKFLOW_SUCCEEDED`
- `AUTOMATION_WORKFLOW_FAILED`
- `AUTOMATION_DEPLOYMENT_STARTED`
- `AUTOMATION_DEPLOYMENT_COMPLETED`
- `AUTOMATION_DEPLOYMENT_FAILED`

Esto permitiría ver la actividad no sólo en WhatsApp, sino también en el panel interno.

---

## 19. Costos esperados

### Costos variables

- WhatsApp Cloud API: bajo para uso interno.
- OpenAI API: bajo si sólo se resumen tareas/logs.
- GitHub Actions: puede ser cero si se usan minutos incluidos o runner propio.
- Copilot: depende del plan y uso agentic.

### Estimación inicial

```text
MVP interno: USD 5–30/mes adicionales
Uso medio con logs/IA: USD 30–80/mes
Uso intensivo con agentes: depende del plan Copilot/GitHub
```

---

## 20. Fases de implementación

### Fase 1 — Webhook WhatsApp básico

Objetivo:

- recibir mensajes,
- validar token,
- responder texto simple.

Entregable:

```text
WhatsApp -> Bot -> Respuesta OK
```

---

### Fase 2 — Comandos y autorización

Objetivo:

- parsear comandos,
- validar número permitido,
- guardar `AutomationCommand`.

Comandos:

```text
/estado
/tarea
/cancelar
```

---

### Fase 3 — Crear GitHub Issues

Objetivo:

- convertir mensajes en issues.
- usar plantilla base para Copilot.

Comandos:

```text
/tarea ...
/copilot ...
```

---

### Fase 4 — Validación PR

Objetivo:

- consultar PR,
- disparar workflow de validación,
- informar resultado.

Comandos:

```text
/validar pr 42
/estado pr 42
```

---

### Fase 5 — Deploy staging

Objetivo:

- deploy staging desde PR o main.
- healthcheck.
- aviso por WhatsApp.

Comando:

```text
/deploy staging pr 42
```

---

### Fase 6 — Deploy producción protegido

Objetivo:

- deploy producción con doble confirmación.
- backup obligatorio.
- migraciones seguras.
- healthcheck.

Comando:

```text
/deploy prod pr 42
CONFIRMO DEPLOY PROD PR 42
```

---

### Fase 7 — Revisión asistida por GPT

Objetivo:

- resumir diff,
- resumir logs,
- detectar riesgos,
- generar checklist final.

Comandos:

```text
/revisar pr 42
/logs pr 42
/checklist deploy pr 42
```

---

## 21. Criterios de aceptación del MVP

El MVP se considera exitoso cuando:

- Se puede mandar `/tarea ...` desde WhatsApp.
- Se crea un issue correcto en GitHub.
- Se puede mandar `/validar pr N`.
- El bot responde el resultado de GitHub Actions.
- Se puede disparar deploy staging.
- Producción exige frase exacta y no ejecuta sin aprobación.
- Todo comando queda auditado.
- Los logs enviados por WhatsApp no exponen secretos.

---

## 22. Decisiones importantes

### Decisión 1

WhatsApp será canal de orquestación, no terminal remota.

### Decisión 2

Copilot debe inspeccionar el repo antes de implementar.

### Decisión 3

GPT ordena intención, revisa logs y genera resúmenes, pero no debe inventar archivos.

### Decisión 4

GitHub Actions será la única vía para validación y deploy.

### Decisión 5

Producción siempre requiere aprobación explícita.

---

## 23. Riesgos

| Riesgo | Mitigación |
|---|---|
| Ejecutar deploy equivocado | doble confirmación + environment protegido |
| Exponer secretos por WhatsApp | sanitización de logs |
| Copilot toca archivos no deseados | issue con restricciones + revisión PR |
| Tests insuficientes | validaciones focales + build workspace |
| Migración Prisma fallida | backup + `migrate deploy` + status previo |
| Número WhatsApp comprometido | allowlist + expiración + confirmación exacta |
| GPT inventa contexto | Copilot debe inspeccionar repo |

---

## 24. Pendientes antes de implementar

- Decidir si `apps/automation-bot` será servicio separado o módulo dentro de API.
- Definir si se usará GitHub App o token personal inicial.
- Definir ambiente staging real.
- Definir dónde guardar auditoría: DB principal o DB separada.
- Definir política de retención de logs.
- Definir si el bot responde sólo a un número o a varios administradores.
- Definir qué comandos quedan prohibidos desde el inicio.

---

## 25. Recomendación final

Implementar primero el camino seguro y de bajo riesgo:

```text
WhatsApp -> Issue -> Copilot -> PR -> Validación -> Aviso
```

Recién después agregar:

```text
Deploy staging -> Deploy producción con doble confirmación
```

No implementar producción hasta que el circuito de issues, PRs, validaciones y notificaciones funcione de forma estable.
