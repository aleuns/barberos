# Estado y próximo paso

Última actualización: 2026-07-25

Estado general: **BASELINE Y PRESETS DESPLEGADOS**

## Base confirmada

- `main@70b7f5b`, limpio y alineado con `origin/main` después de integrar la Línea 10.
- PR #17 de presets fusionado por squash.
- Línea visual publicada e integrada mediante PR #18.
- Reconciliación del baseline publicada e integrada mediante PR #20.
- Producción alineada con `main@486fe14` y 59/59 migraciones.
- No se usaron ramas históricas como evidencia del estado de `main`.

## Producto e infraestructura absorbidos por `main`

- TurnoGestor, TurnoSalón y TurnoConsulta son entradas comerciales de una plataforma única.
- `barberiaId` sigue siendo la frontera operativa; no existe renombrado destructivo.
- `Cuenta.primarySpecialtyId`, atribución comercial y `ResolvedProductProfile` están integrados.
- terminología y módulos recomendados viven en el perfil, sin reemplazar permisos.
- `packages/ui-foundation` comparte tokens, temas, nombres semánticos de iconos y contratos sin JSX.
- el catálogo de presets es versionado.
- PR #17 persiste procedencia y aplica presets de forma explícita, aditiva, transaccional e idempotente.
- infraestructura, migración en imagen, smoke público y TLS webroot continúan documentados como completados.
- procedencia de presets y reconciliación histórica ya están aplicadas en producción.

## Línea 08 completada

Integración: `main@33238cd`.

La operación `POST /api/servicios/presets/aplicar`:

- exige confirmación literal;
- conserva servicios existentes;
- registra preset, versión, cuenta, Sucursal, usuario y fecha;
- identifica servicios creados;
- distingue `CREATED`, `EXISTING` y `SKIPPED`;
- crea sólo faltantes;
- reintenta sin duplicar;
- preserva datos al cambiar de especialidad.

Validación focal:

- shared 4/4;
- API 4/4 para primer intento, reintento, parcial y cambio de especialidad;
- build shared/API y Prisma generate correctos.

El smoke posterior encontró drift histórico en el baseline de migraciones: una base vacía puede quedar 58/58 en `migrate status` y aun no contener columnas anteriores como `Cuenta.canBeRestored`. La migración nueva de presets sí se aplicó. La base QA temporal se alineó con `prisma db push` para continuar; corregir el baseline queda como línea técnica separada.

## Línea 09 completada

Objetivo: continuar la biblioteca visual mediante Agenda del día y Detalle del turno, sin mezclar onboarding, pagos, permisos nuevos ni capacidades clínicas.

Incorporado en la rama:

- `BFThemeProvider` para los tres temas;
- catálogo ampliado de iconos semánticos;
- contratos de badge, estado, contexto, tarjeta y jerarquía de acciones;
- entrada directa a Home;
- “Todas las sucursales” para Owner multi-sucursal sin selección previa;
- contexto y campanita en encabezado;
- bottom navigation persistente;
- Agenda agrupada con tarjetas compactas;
- Detalle con resumen primero y progressive disclosure;
- barra de acciones, BottomSheet, confirmación y éxito;
- carga, vacío y error;
- Sucursal real en tarjetas de vista consolidada.

Consumidores:

- Home: encabezado, contexto, notificaciones, rail y bottom navigation;
- Agenda: encabezado, rail, tarjeta, estados y agrupación;
- Detalle: resumen, disclosure, barra, acciones secundarias y confirmación.

Web no comparte JSX y todavía no implementa equivalentes sin un consumidor real.

## Validación ejecutada

- UI foundation: 6/6;
- build API: correcto;
- typecheck mobile: correcto;
- build e instalación APK debug desde terminal: correctos;
- Android emulado mediante `emulator-5554`;
- 360, 390 y 430 dp;
- texto largo;
- Agenda vacía, pocos turnos y 13 turnos;
- error de API, reintento, confirmación y éxito;
- temas TurnoGestor, TurnoSalón y TurnoConsulta;
- Owner con una y múltiples sucursales;
- rol `STOCK` sin Agenda ni acción rápida.

El dispositivo listado por `adb` es un emulador. El único bloqueo de QA físico es conectar un teléfono y aceptar su clave RSA.

## Pendiente real

1. Implementar el próximo slice de alta y reprogramación guiada de turnos.
2. Repetir el smoke en un teléfono Android físico.
3. Mantener el onboarding de presets fuera de estas líneas hasta diseñar su consumidor.

## Línea 10 completada

Integración: PR #20 mediante squash merge `70b7f5b`.

La auditoría comprobó que 58/58 migraciones no equivalían al schema actual. La migración de reconciliación agrega los objetos históricos faltantes de forma tolerante a instalaciones ya alineadas y normaliza constraints, defaults e índices.

Validación actual:

- base vacía: 59/59;
- diff Prisma: cero;
- seed dev y demo: 9/9 escenarios cada uno;
- esquema previamente alineado y con datos: migración correcta;
- conteos preservados: 9 cuentas, 27 usuarios y 37 turnos.

Prisma, shared, API, UI foundation, web y landing compilan correctamente; la prueba focal del catálogo de planes pasa 2/2.

La línea también corrige el orden de seed para poblar `PlanCatalog` antes de crear cuentas sujetas a su foreign key.

Producción quedó en `main@486fe14` con:

- backup previo válido;
- 59/59 migraciones y cero fallidas;
- 6 cuentas, 9 usuarios y 5 turnos preservados;
- API healthy;
- `nginx -t` correcto en gateway, web y landing;
- smoke público 14/14;
- TLS válido y renovación automática activa.

El único diff remanente es la tabla histórica `_backup_WhatsAppChannel_20260702`; se preservó deliberadamente y no afecta el schema funcional.

## Próximo slice

Alta y reprogramación guiada de turnos:

- reutilizar encabezado, contexto, estados y barra fija;
- evitar formularios móviles largos;
- pedir detalles por etapas;
- mantener acciones frecuentes a un toque;
- no introducir permisos, pagos ni registros clínicos.

## Decisiones vigentes

- una base funcional y una API para todas las verticales;
- contratos semánticos compartidos y renderizado específico por plataforma;
- migración visual incremental mediante consumidores reales;
- perfil como recomendación, permiso como autorización;
- presets opt-in, aditivos e idempotentes;
- entrada directa y contexto mobile en encabezado;
- navegación inferior estable en el flujo operativo;
- componentes BF como adaptadores durante la transición;
- sin renombrado destructivo de identificadores legacy.

El backlog y el diagrama actualizado están en [06-plan-de-ejecucion-pendiente.md](./06-plan-de-ejecucion-pendiente.md).
