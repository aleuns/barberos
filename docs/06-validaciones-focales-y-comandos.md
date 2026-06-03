# Validaciones focales y comandos para agentes

## Fecha de consolidación

3 de junio de 2026.

## Objetivo

Definir cómo pedir a Copilot/agentes que validen cambios sin gastar tiempo en builds o suites innecesariamente amplias.

## Política general

Aplicar validaciones focales primero.

Orden recomendado:

1. Diagnóstico de archivos tocados.
2. Chequeo de tipos o lint focal si existe.
3. Tests focales del módulo modificado.
4. Build del workspace afectado.
5. Suites más amplias sólo si el alcance lo justifica.

## Workspaces habituales

- `@barberos/api`
- `@barberos/web`
- `@barberos/landing`
- `@barberos/shared`

## Builds puntuales

```bash
npm run build -w @barberos/api
npm run build -w @barberos/web
npm run build -w @barberos/landing
npm run build -w @barberos/shared
```

Ejecutar `shared` sólo si se tocan contratos compartidos.

## Tests API focales

Ejemplos usados o esperados durante estos slices:

```bash
npm run test -w @barberos/api -- src/modules/auth.register.test.ts
npm run test -w @barberos/api -- src/modules/system-benefits.test.ts
```

## Tests web focales

Ejemplos:

```bash
cd apps/web && npm exec vitest run src/App.test.tsx
cd apps/web && npm exec vitest run src/pages/SystemBenefitsPage.test.tsx
cd apps/web && npm exec vitest run src/App.test.tsx src/pages/SystemBenefitsPage.test.tsx
```

## Tests landing focales

Ejemplo conceptual:

```bash
cd apps/landing && npm exec vitest run src/App.test.tsx
```

Ajustar al nombre real de archivo.

## Cuando la salida se trunca

Pedir siempre log + exit code.

Patrón:

```bash
npm run build -w @barberos/web 2>&1 | tee /tmp/build-web.log; echo EXIT_CODE:${PIPESTATUS[0]}
```

Para vitest:

```bash
cd apps/web && npm exec vitest run src/App.test.tsx 2>&1 | tee /tmp/app-test.log; echo EXIT_CODE:${PIPESTATUS[0]}
```

## Producción

No usar:

```bash
prisma db push
```

en producción.

Usar:

```bash
npx prisma migrate deploy --schema prisma/schema.prisma
```

Si se ejecuta desde Docker producción, usar el patrón del `docker compose` productivo del proyecto.

## Reglas por temática

### Beneficios / LANDING30

Validar:

- backend auth/register;
- benefit-codes service;
- system benefits;
- App/RegisterPage;
- landing CTA;
- build web/landing/api según toque.

No tocar:

- MP;
- Rebill;
- provider selection.

### Templates/Códigos/Asignaciones

Validar:

- `SystemBenefitsPage.test.tsx`;
- `system-benefits.test.ts` si se toca backend;
- build web;
- build api sólo si cambia endpoint.

### Cuentas desactivar/soft delete

Validar:

- system accounts backend;
- access decision;
- SystemAccountsPage;
- build api/web.

### Public booking comunicación

Validar:

- public booking backend;
- landing/public portal;
- notifications;
- email notify;
- build api/web.

## Entregable estándar para Copilot

Todo cierre debe informar:

- archivos modificados;
- qué se cambió funcionalmente;
- tests ejecutados;
- exit codes;
- builds ejecutados;
- exit codes;
- advertencias residuales;
- qué no se tocó.

## Regla de confianza

No aceptar frases como:

```text
parece que pasó
no mostró error
creo que quedó
```

Pedir siempre resultado verificable:

```text
Test X: N/N OK, exit code 0.
Build Y: OK, exit code 0.
```

