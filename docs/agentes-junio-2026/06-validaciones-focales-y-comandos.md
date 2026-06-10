# Validaciones focales y comandos para agentes

## Fecha de consolidación

4 de junio de 2026.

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

## Notificaciones y eventos app/Superadmin

Para slices que toquen contratos de notificación, provider web, emisión backend o lectura por plano operativo/plataforma, validar como mínimo:

### Tests focales

```bash
npm run test:file -w @barberos/api -- src/modules/payments.manual-activation.test.ts
npm run test -w @barberos/web -- src/lib/notifications.test.tsx
```

### Builds recomendados

```bash
npm run build -w @barberos/shared
npm run build -w @barberos/api
npm run build -w @barberos/web
```

### Qué cubre este set

- emisión backend de `AppNotification`
- lectura de notificaciones operativas y de Superadmin
- polling web
- badge y toast
- navegación por `targetUrl`
- compatibilidad de contratos compartidos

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

Si hay drift Prisma en desarrollo o staging:

- no usar `reset` como atajo sin autorización explícita;
- no usar `db push` para resolver incertidumbre de historial;
- primero relevar drift, migraciones modificadas y estrategia segura.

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

### Notificaciones y eventos

Validar:

- contratos compartidos de `notifications`;
- filtros por `barberiaId` o `barberiaId = null` según plano;
- destinatarios correctos;
- ausencia de sistemas paralelos;
- privacidad de metadata y UI;
- no mezclar toast con validaciones inline.

### Política mobile operativa

Para slices mobile operativos como Turnos, Solicitudes, Ventas, Clientes o Barberos, validar como mínimo:

#### Tests focales

```bash
npm run test -w @barberos/web -- src/features/appointments/components/AppointmentDialog.test.tsx src/pages/TurnosPage.test.tsx
```

Adaptar el set al módulo tocado, pero mantener el mismo principio:

- test del contenedor o página;
- test del diálogo o formulario mobile si existe;
- test del layout o chrome global si cambia capas o drawers.

#### Build recomendado

```bash
npm run build -w @barberos/web
```

#### Validación responsive mínima

Verificar en navegador real o automatizado:

- `360px`;
- `390px`;
- `430px`.

Controlar en cada viewport:

- menú global accesible desde cualquier scroll;
- contexto activo visible y usable;
- filtros en bottom sheet con backdrop;
- `Limpiar`, `Cancelar` y `Aplicar` visibles en filtros;
- draft separado de filtros aplicados;
- footer sticky de edición con `Cancelar` y `Guardar` o `Aceptar` o `Confirmar` visibles;
- footer pegado abajo y no flotando en una zona intermedia del formulario;
- último campo visible sin quedar tapado gracias al padding inferior del contenido;
- action bar normal de pantalla oculta o fuera de prioridad mientras se edita;
- ausencia de intercepción táctil por `z-index` del header, contexto o drawer.

#### Qué no ampliar en este tipo de tarea

- backend;
- Prisma;
- pagos;
- Mercado Pago;
- Rebill;
- provider selection;
- lógica de negocio del módulo.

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
