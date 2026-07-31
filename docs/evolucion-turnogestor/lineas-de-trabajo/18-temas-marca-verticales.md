# Línea 18 - Temas de marca verticales

Estado: **VALIDACION LOCAL**

Última actualización: 2026-07-31

## Alcance

Sobre `main`, sin commit, push, PR ni despliegue, se alineó la identidad cromática de TurnoGestor, TurnoSalón y TurnoConsulta en los accesos, onboarding y landings. No se modificaron Prisma, migraciones, permisos, reglas de negocio, pagos ni infraestructura.

Composición UI aplicada:

- mobile: pantallas completas de Login, Registro y servicios sugeridos; acciones y navegación permanecen dentro del flujo existente;
- web: Login, selector de especialidad, Registro y Onboarding mantienen wizard y formularios compactos;
- landing comercial: mismo layout responsive, con tokens resueltos por sitio;
- landing pública: mantiene la landing de cuenta; el color configurado por el negocio conserva prioridad para CTAs.

## Contrato

`packages/shared/src/index.ts` incorpora `BrandTheme` y los resolutores:

- `resolveBrandKeyForProductProfile()`;
- `resolveBrandTheme(productProfile)`;
- `resolveBrandThemeForMarketingSite(siteId)`.

El contrato define `primary`, `onPrimary`, `primarySoft`, `accent`, `background`, `surface`, `text`, `muted` y `border`; las tres marcas pueden definir `secondaryAccent`. TurnoConsulta usa texto `#102A32` sobre su primario `#5CA69D` para evitar texto blanco de bajo contraste.

La clasificación de `veterinaria` se unificó como TurnoConsulta en el resolver de marca y el de tema.

La decisión durable de fuente de verdad, alcance inicial y prioridad del branding de cuenta quedó registrada en [ADR-006](../decisiones/ADR-006-temas-verticales-y-branding-de-cuenta.md).

## Consumidores

- `packages/ui-foundation/src/themes.ts` adopta la paleta semántica; los estados funcionales continúan independientes.
- Mobile: `BFChip`, Login y Registro consumen `useBFTheme()`. Bottom navigation, cards, botones y servicios sugeridos ya consumían el tema dinámico.
- Web: `BrandThemeScope` define variables CSS para los flujos de acceso y onboarding. No cambia `ink`, `copper` ni la sidebar global.
- Landing comercial: los alias Tailwind `obsidian`, `gold`, `copper`, `sand`, `ivory` y `mist` se resuelven con variables por sitio. `/turnosalon.html` y `/turnoconsulta.html` resuelven su sitio también bajo Vite local.
- Landing pública: `GET /api/public/landing/by-slug/:slug` expone sólo `account.productProfile.specialty.slug` y `area.slug`. La web usa ese dato para el fallback de tema; `landing.primaryColor` sigue siendo el override de cuenta.

## Contraste y validación

Ratios calculados para acción primaria:

- TurnoGestor `#073B46` sobre blanco: 12.19:1;
- TurnoSalón `#0A5963` sobre blanco: 8.01:1;
- TurnoConsulta `#5CA69D` con `#102A32`: 5.29:1.

En fondos petróleo de la landing comercial, TurnoConsulta usa `primarySoft #E1F1EF` como énfasis legible; el acento petróleo profundo queda reservado para superficies y detalle.

Validación local ejecutada:

- resolver compartido: 10/10;
- UI foundation build: correcto;
- typecheck mobile: correcto;
- API build: correcto;
- web build: correcto;
- landing build: correcto;
- prueba focal de landing pública: 40/40;
- Playwright local: TurnoGestor desktop, TurnoSalón 430 px, TurnoConsulta 390 px y Login web 390 px sin overflow horizontal; assets, títulos y variables de sitio correctos;
- `git diff --check`: correcto.
- suite pública API: 76/77; el contrato de perfil mínimo pasó. Permanece un fallo no relacionado de disponibilidad multi-Sucursal que esperaba `201` y recibió `409`.

## Ajuste local de landing comercial

Sobre cambios locales sin commit, push, PR ni despliegue, las tres entradas comerciales adoptan el mismo patrón legible de superficies claras: fondo de marca pastel alternado con blanco, cards claras, agenda con estados funcionales legibles y acciones sólidas con texto blanco.

Paleta final de la landing comercial:

- TurnoGestor: base neutra blanco/gris frío (`background #F6F7F9`, `secondaryAccent #D7DEE8`);
- TurnoSalón: crema cálido (`background #FAF3EA`, `secondaryAccent #D98A72`);
- TurnoConsulta: verde pálido (`background #F1F8F6`, `secondaryAccent #8CC7DE`).

El navbar comercial usa wordmark horizontal único y mantiene la misma geometría antes y después del sticky. Las acciones sólidas resuelven `#073B46` con texto blanco para TurnoGestor, `#0E4652` para TurnoConsulta y dorado con texto oscuro para TurnoSalón.

Archivos principales: `packages/shared/src/index.ts`, `apps/landing/src/App.tsx`, `apps/landing/src/styles.css` y componentes de landing comercial bajo `apps/landing/src/components/`.

Validación local: build compartido y build de landing correctos; Playwright local verificó TurnoGestor en desktop, 390 px y 430 px sin overflow horizontal, agenda modal oculta en mobile, superficies `#F6F7F9`/blanco, CTAs con contraste y navbar estable antes/después de scroll. Smoke de regresión: TurnoSalón y TurnoConsulta mantienen sus logos, fondos y ausencia de overflow. Pendiente: revisión visual humana y autorización explícita antes de commit o publicación.

## Catálogo de especialidades en registro

Sobre cambios locales sin commit, push, PR ni despliegue, `apps/web/src/pages/SpecialtyStartPage.tsx` muestra en cada tarjeta de área una muestra de hasta tres especialidades por nombre antes de que la persona seleccione el área. Cuando existen más, indica que hay otras especialidades sin mostrar una cantidad. La selección final continúa en la grilla de especialidades y no se amplía la pantalla inicial con catálogos extensos.

El endpoint productivo `GET /api/public/specialty-areas?site=consulta` respondió 29 especialidades activas en Salud, 6 en Salud mental, 9 en Legal y 3 en Rehabilitación durante la comprobación local del 2026-07-31. La vista local de registro puede mostrar sólo Kinesiología cuando `localhost:4000` no está disponible: es el fallback reducido definido en `apps/web/src/lib/registerSpecialties.ts`, no el catálogo productivo.

Validación local: build web correcto; smoke con respuesta simulada de catálogo completo en desktop y 390 px, sin error de carga ni overflow horizontal. Pendiente: revisión visual humana y autorización explícita antes de commit o publicación.

## Pendientes reales

- revisar en Android físico Login y Registro con las nuevas paletas;
- migrar panel operativo web y Superadmin por componentes compartidos, en una línea separada;
- validar la landing pública con una cuenta real de TurnoSalón y otra de TurnoConsulta después de cargar datos de QA, sin alterar el branding de cuenta.
