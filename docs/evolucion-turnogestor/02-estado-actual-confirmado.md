# Estado actual confirmado

Estado: **RELEVAMIENTO ACTUALIZADO**

Fecha de corte: 2026-07-18

Rama base relevada: main

Commit base de corte: 9f9b10c86726bd249d584dbd5643d6764123258f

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

Esto no equivale todavía a un sistema de diseño compartido entre web, landing y móvil.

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
- La separación comercial por host todavía requiere desplegar y validar la rama de fundación.
- Barberos.Fashion debe redirigir a TurnoSalón según ADR-002.
- No existen cuentas activas que requieran migración de datos o compatibilidad progresiva.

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

Después de cerrar la fundación de dominios, la siguiente línea prioritaria inventaría componentes de web y mobile, tokens, iconos, pantallas frecuentes, patrones duplicados y deuda responsive.
