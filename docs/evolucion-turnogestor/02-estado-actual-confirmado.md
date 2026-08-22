# Estado actual confirmado

Estado: **RELEVAMIENTO ACTUALIZADO**

Fecha de corte: 2026-08-22

Rama base relevada: main

Commit base de corte: beeb1d3 (2026-08-04)

Este documento sólo afirma lo comprobado en el repositorio. Los cambios locales que todavía no hayan sido subidos deben considerarse no verificados.

## Stack y estructura confirmados

El repositorio es un monorepo npm workspaces.

- apps/api: Fastify, TypeScript, Prisma y Zod.
- apps/web: React, TypeScript, Vite y Tailwind.
- apps/landing: landing comercial React/Vite.
- apps/mobile: aplicación móvil con scripts de desarrollo y Android.
- packages/shared: contratos, validaciones y metadata compartida.
- packages/api-client: cliente de API para superficies compartidas.
- PostgreSQL como base persistente.

## Modelo operativo existente

- Cuenta funciona como capa comercial.
- barberiaId continúa como frontera operativa de tenancy.
- Existe contexto de sucursal.
- No corresponde una migración destructiva de nombres internos.
- La interfaz puede evolucionar hacia términos genéricos sin debilitar el aislamiento.

## Capacidades existentes de alto valor

Se confirmaron autenticación, multi-tenancy, suscripciones, profesionales, agenda, reservas públicas, clientes, servicios, ventas, cobros, caja, inventario, proveedores, compras, sucursales, landing pública, WhatsApp, conversaciones, notificaciones, atribución, Mercado Pago y comunicaciones públicas.

Este inventario no implica que todas las superficies tengan el mismo grado de madurez o adaptación móvil.

## Reservas públicas sobre Turno

Confirmado en `main` (`1e77476` y `19524be`, 2026-08-03): `PublicBookingRequest` fue eliminado. La reserva pública crea directamente un `Turno` con `source: PUBLIC_LANDING` (`schema.prisma`), estado `PENDIENTE` (aprobación manual) o `CONFIRMADO` (auto), y el portal de cliente se enlaza a `Turno` mediante `PublicBookingAccessToken.turnoId`.

Dos migraciones destructivas acompañan el cambio y están confirmadas en `main` pero **no aplicadas en producción**: `20260803120000_add_turno_public_booking_access_token` (borra tokens de portal) y `20260803130000_remove_public_booking_request` (borra histórico y tabla). Ver [10-estado-y-proximo-paso.md](./10-estado-y-proximo-paso.md).

## WhatsApp y comunicaciones

Confirmado en `main`: el canal WhatsApp opera sobre Meta Cloud API con `WhatsAppChannel` dual (`ownerType PLATFORM | ACCOUNT`, `provider String @default("META_CLOUD")`), asistente de reservas determinístico, bot institucional, bandeja de conversaciones y notificaciones transaccionales de turnos. **No hay Template API implementada**: todos los envíos son texto libre, por lo que fuera de la ventana de 24 horas de Meta no pueden entregarse mensajes (limitación confirmada, no deuda planificada). El reemplazo o coexistencia con WAHA es una decisión pendiente, no implementada. Detalle en [Línea 19](./lineas-de-trabajo/19-canal-whatsapp-y-provider.md).

## Áreas y especialidades

Commits relevantes del 2026-07-14:

- ecd66bf: administración de especialidades.
- 7036eca: landings públicas por especialidad.
- ab1f1b5: atribución de especialidad y sitemap.
- 9d2d104: despliegue y proxy del sitemap.

Estado confirmado:

- existen entidades de área y especialidad;
- se utilizan dos niveles;
- las especialidades pueden publicarse como landing;
- existe contenido SEO y canonical;
- el sitemap incluye especialidades activas y excluye áreas;
- el registro puede persistir specialtySlug;
- existe administración del catálogo.

Integrado en `main` mediante el PR #3 y el commit `d046784`:

- registro compartido de TurnoGestor, TurnoSalón y TurnoConsulta;
- resolución de identidad por hostname;
- filtrado de áreas y especialidades por vertical;
- canonical y sitemap por dominio;
- una misma landing y API para las tres entradas comerciales.

Confirmado además en `main`:

- configuración efectiva de especialidad por cuenta;
- terminología y módulos recomendados en el perfil resuelto;
- catálogo compartido de presets versionados;
- persistencia de procedencia y aplicación aditiva e idempotente mediante PR #17.

Continúan pendientes el onboarding visual, formularios o registros, recursos reservables y capacidades específicas de TurnoConsulta.

## Aplicación móvil

El repositorio contiene apps/mobile y componentes BF como BFHeader, BFCard, BFEmptyState, BFInlineNotice, BFTextInput y BFStatusBadge. También se confirmaron selección de contexto, inicio del día y venta rápida.

Integrado en `main` mediante PR #5 y `e4df4c3`:

- `packages/ui-foundation` con tokens, temas, iconos y contratos de acciones rápidas;
- adaptador de tema TurnoSalón para los componentes BF;
- `BFIcon` y `BFQuickActionRail`;
- Home como primer consumidor real;
- typecheck mobile, arranque de Expo/Metro y QA responsive web en 360, 390 y 430 px.

Esto no equivale todavía a un sistema de diseño completo compartido entre web, landing y móvil. La pasada en Android real quedó como riesgo residual aceptado al fusionar PR #5. La Línea 09 ya recorrió Home, Agenda y Detalle en Android emulado desde un APK debug construido sin Android Studio; un teléfono físico continúa pendiente.

PR #18 integra la Línea 09: encabezado y selector de contexto, notificaciones, navegación inferior persistente, Agenda compacta, Detalle progresivo, estados de vista, BottomSheet y barra de acciones. Fue validada en 360, 390 y 430 dp, tres temas, roles restringidos y cuentas con una o varias sucursales.

PR #23 integra la Línea 11 en `main@3200ff7`:

- alta guiada de turnos en cinco pasos desde Agenda;
- reprogramación guiada en dos pasos desde Detalle;
- selección de cliente existente, servicio y profesional compatibles;
- horarios derivados de disponibilidad y ocupaciones reales;
- reserva redondeada a la grilla operativa de 15 minutos;
- contratos compartidos de pasos y estados de selección, con JSX específico de React Native;
- confirmación y éxito sin pagos ni movimientos de caja.

El recorrido creó y reprogramó turnos reales sobre Android emulado y una base PostgreSQL temporal. Siguen pendientes el inventario completo, equivalentes web con consumidores reales, accesibilidad asistida adicional y el smoke en teléfono físico.

## Infraestructura y dominios

- `nginx.prod.conf` está versionado y contiene los dominios confirmados y certificados de producción.
- `turnogestor.com`, `turnosalon.com` y `turnoconsulta.com` ya resuelven hacia la landing desplegada.
- La separación comercial por host está desplegada y validada.
- `barberos.fashion` queda como dominio legado y debe redirigir a TurnoSalón según ADR-002.
- No existen cuentas activas que requieran migración de datos o compatibilidad progresiva.
- PR #4, fusionado como `b25722c`, agregó protecciones, runbooks y smoke tests públicos.
- La reconstrucción completa desde un clon limpio sigue pendiente hasta versionar los archivos productivos permitidos que aún viven fuera del repositorio.

## Configuración de cuenta

Integrado en `main` mediante PR #6 y `fe2c6ff`:

- `Cuenta.primarySpecialtyId`;
- origen comercial mediante `MarketingAttribution.acquisitionSiteId`;
- resolución de especialidad activa durante el registro;
- `productProfile` en registro, login y `/auth/me`;
- compatibilidad con cuentas generales sin especialidad.

La migración completa fue validada desde cero sobre PostgreSQL temporal. Su aplicación y el smoke de sesión en el entorno de destino continúan pendientes y no se presentan como despliegue confirmado.

Integrado mediante PR #7 y `4e0d8aa`, la API usa un único resolver para producir `ResolvedProductProfile` y valida la salida contra el contrato compartido.

Integrado mediante PR #8 y `d39c5f6`, Compose, Dockerfiles, `.dockerignore` y Nginx internos quedaron versionados. Un clon limpio del commit construyó API, web y landing y validó Compose, Nginx, Prisma CLI y políticas de cache.

Producción quedó alineada con `main@39010a2`. La migración de especialidad fue aplicada, API quedó healthy, el smoke público pasó 14/14 y el smoke autenticado validó registro, login y `/auth/me` con limpieza del tenant temporal. Ambos certificados TLS usan `webroot`, vencen el 2026-10-22 y superaron `certbot renew --dry-run`.

PR #14 agregó terminología y navegación al perfil resuelto sin reemplazar permisos. PR #15 agregó el catálogo compartido de presets versionados y la política aditiva e idempotente de ADR-004.

PR #16 cerró y alineó la documentación de esas dos líneas.

PR #17 fue fusionado en `main@33238cd`:

- procedencia estable por servicio;
- registro auditable de aplicación e ítems;
- endpoint `POST /api/servicios/presets/aplicar`;
- confirmación explícita;
- resultado `CREATED`, `EXISTING` y `SKIPPED`;
- transacción serializable y reintento;
- pruebas de primer intento, reintento, aplicación parcial y cambio de especialidad.

El relevamiento QA posterior detectó deuda histórica en el baseline: `migrate deploy` puede dejar las 58 migraciones marcadas como aplicadas sobre una base vacía y aun así faltar columnas anteriores como `Cuenta.canBeRestored`. La migración nueva de presets sí se aplicó; no debe interpretarse el conteo 58/58 como prueba suficiente de reconstrucción completa del esquema. La base QA aislada se alineó con `prisma db push` únicamente para continuar el smoke.

PR #20 fue fusionado en `main@70b7f5b`. La Línea 10 reconcilia el drift completo mediante una migración aditiva e idempotente. En bases temporales demostró 59/59, diff cero, seeds dev y demo 9/9 y preservación de conteos al ejecutarse sobre un esquema previamente alineado.

El 2026-07-25 producción se alineó con `main@486fe14`. Las migraciones de presets y reconciliación se aplicaron con backup previo y `prisma migrate deploy`: 59/59, cero fallidas, conteos 6 cuentas/9 usuarios/5 turnos preservados, API healthy y smoke público 14/14. El diff remanente se limita a `_backup_WhatsAppChannel_20260702`, una tabla histórica ajena al modelo que no se eliminó.

Desde ese corte, `main` avanzó 50 commits hasta `beeb1d3` (2026-08-04) sin nuevo despliegue productivo. El siguiente deploy arrastra las dos migraciones destructivas del corte de reservas públicas.

## Deuda documental

- README.md todavía presenta “Barbería Manager SaaS”.
- AGENTS.md describe un mapa anterior del producto.
- algunos documentos históricos (`docs/flujo-solicitudes-turno-publicas.md`, `docs/canales-comunicacion-whatsapp-business-platform.md` y notas de `docs/agentes-junio-2026/`) describen `PublicBookingRequest` como entidad vigente cuando ya fue eliminada; quedan rotulados como reemplazados y apuntan a este documento.
- la estrategia estaba distribuida entre conversaciones y documentos históricos.

## Riesgos

1. Crear componentes locales mientras se intenta construir una biblioteca.
2. Reescribir todo antes de validar el patrón.
3. Confundir diseño compartido con implementación idéntica en web y React Native.
4. Publicar especialidades sin presets reales.
5. Prometer capacidades clínicas sin permisos y auditoría suficientes.
6. Cambiar identificadores legacy de forma destructiva.
7. Trabajar sobre documentación sin verificar código.
8. Desplegar `main` sin decidir el destino del histórico de `PublicBookingRequest` y de los tokens de portal vigentes.
9. Mensajes de WhatsApp fuera de la ventana de 24 horas sin Template API implementada.

## Próximo relevamiento

El slice mobile de Clientes ya está confirmado en `main` (`34d9c60`). Pendiente: QA en teléfono físico, historial operativo del Cliente y la decisión de canal Meta/WAHA ([Línea 19](./lineas-de-trabajo/19-canal-whatsapp-y-provider.md)).
