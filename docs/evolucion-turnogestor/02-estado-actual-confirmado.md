# Estado actual confirmado

Estado: **RELEVAMIENTO ACTUALIZADO**

Fecha de corte: 2026-07-25

Rama base relevada: main

Commit base de corte: 946b6a498c34ea378bdd46fc2faa79af60c78f35

Este documento sólo afirma lo comprobado en el repositorio remoto. Los cambios locales que todavía no hayan sido subidos deben considerarse no verificados.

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

Pendiente de comprobar:

- configuración efectiva de la cuenta después del registro;
- presets de servicios;
- terminología dinámica;
- módulos visibles;
- formularios o registros;
- recursos reservables;
- relación con la vertical comercial.

## Aplicación móvil

El repositorio contiene apps/mobile y componentes BF como BFHeader, BFCard, BFEmptyState, BFInlineNotice, BFTextInput y BFStatusBadge. También se confirmaron selección de contexto, inicio del día y venta rápida.

Integrado en `main` mediante PR #5 y `e4df4c3`:

- `packages/ui-foundation` con tokens, temas, iconos y contratos de acciones rápidas;
- adaptador de tema TurnoSalón para los componentes BF;
- `BFIcon` y `BFQuickActionRail`;
- Home como primer consumidor real;
- typecheck mobile, arranque de Expo/Metro y QA responsive web en 360, 390 y 430 px.

Esto no equivale todavía a un sistema de diseño completo compartido entre web, landing y móvil. La pasada en Android real quedó como riesgo residual aceptado al fusionar PR #5.

Pendiente de relevar:

- inventario completo;
- tokens;
- duplicaciones;
- navegación y cobertura por rol;
- accesibilidad;
- comportamiento en 360, 390 y 430 px;
- distancia entre móvil nativo y web responsive;
- límites para compartir implementación entre React DOM y React Native.

## Infraestructura y dominios

- `nginx.prod.conf` está versionado y contiene los dominios nuevos y certificados de producción.
- Los tres dominios ya resuelven hacia la landing desplegada.
- La separación comercial por host está desplegada y validada.
- Barberos.Fashion debe redirigir a TurnoSalón según ADR-002.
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

PR #16 cerró y alineó la documentación de esas dos líneas. En este corte de `main` todavía no existen migraciones, procedencia ni endpoint para aplicar presets; ese trabajo vive en la Línea 08 en validación y no se presenta aquí como integrado.

## Deuda documental

- README.md todavía presenta “Barbería Manager SaaS”.
- AGENTS.md describe un mapa anterior del producto.
- algunas instrucciones y limitaciones pueden estar obsoletas;
- no existía un checkpoint único hacia TurnoGestor;
- la estrategia estaba distribuida entre conversaciones y documentos históricos.

## Riesgos

1. Crear componentes locales mientras se intenta construir una biblioteca.
2. Reescribir todo antes de validar el patrón.
3. Confundir diseño compartido con implementación idéntica en web y React Native.
4. Publicar especialidades sin presets reales.
5. Prometer capacidades clínicas sin permisos y auditoría suficientes.
6. Cambiar identificadores legacy de forma destructiva.
7. Trabajar sobre documentación sin verificar código.

## Próximo relevamiento

Comprobar la migración y el contrato de sesión en el entorno de destino. En paralelo, completar la Línea 04 para centralizar la resolución del `ResolvedProductProfile` compartido antes de implementar terminología, módulos, acciones, presets u onboarding.
