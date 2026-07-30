# Línea 17 — Assets de marca TurnoGestor

Estado: **VALIDACION LOCAL**

Última actualización: 2026-07-30

## Alcance

Se incorporó el paquete visual de TurnoGestor, TurnoSalón y TurnoConsulta sin modificar backend, Prisma, rutas, dominios, pagos, infraestructura, package ids ni contratos legacy.

## Estructura incorporada

- `apps/web/public/brand/{turnogestor,turnosalon,turnoconsulta}`
- `apps/landing/public/brand/{turnogestor,turnosalon,turnoconsulta}`
- `apps/mobile/assets/brand/{turnogestor,turnosalon,turnoconsulta}`

Cada carpeta contiene sólo PNG de runtime: logo horizontal normal/light/dark, iconos, favicon y splash cuando aplica. No se incorporaron el ZIP, previews, composites fuente ni aliases de `flat/`.

Se eligió una estructura por aplicación porque web y landing usan `public/` de Vite, y mobile empaqueta assets locales de Expo. Un paquete compartido de binarios añadiría configuración de bundling sin eliminar duplicación de distribución.

## Reglas de marca

`resolveBrandForProductProfile(productProfile)` vive en `packages/shared/src/index.ts` y devuelve `brandKey`, nombre, logos, icono, favicon, splash y color primario.

- sin perfil: TurnoGestor;
- `estetica-y-bienestar` o barbería: TurnoSalón;
- salud, salud mental, rehabilitación y legal: TurnoConsulta.

`resolveBrandForMarketingSite(siteId)` usa la identidad comercial de `main`, `salon` o `consulta` para la landing.

## Superficies actualizadas

- Mobile: app icon, favicon y splash TurnoGestor; login y carga con TurnoGestor; registro muestra la vertical una vez elegida la especialidad.
- Web interna: favicon TurnoGestor; login TurnoGestor; sidebar y onboarding resuelven la marca desde `productProfile`; Superadmin conserva TurnoGestor.
- Landing comercial: navbar, hero, footer, favicon y `og:image` usan TurnoGestor, TurnoSalón o TurnoConsulta según hostname.

## Límite conocido

La landing pública de cuentas conserva su logo propio cuando el payload lo expone. Su payload frontend actual no incluye `productProfile`, por lo que el fallback dinámico TurnoSalón/TurnoConsulta no se añadió: hacerlo exigiría cambiar API, fuera de alcance. El fallback visual institucional existente sigue siendo TurnoGestor y debe completarse en una línea autorizada de contrato público.

## Assets faltantes y deuda visual

El paquete incluye todas las variantes runtime requeridas. Sus SVG son wrappers con PNG embebido, no vectores editables reales; por esta razón la integración usa PNG. Antes de producción final se deben solicitar SVG vectoriales reales a diseño.

## Validación

- `npm run build -w @barberos/shared`: correcto;
- `npx tsx --test packages/shared/src/product-profile.test.ts`: 9/9;
- `npm run typecheck:mobile`: correcto;
- `npm run build -w @barberos/web`: correcto;
- `npm run build -w @barberos/landing`: correcto;
- `npm run android:prod:apk -w @barberos/mobile`: APK release correcto;
- Playwright local: landing TurnoGestor en desktop, 390 px y 430 px; login web en 390 px y 430 px; sin overflow horizontal, logos y favicon TurnoGestor visibles.

El port-forward local no conserva los hosts de producción, por lo que `turnosalon.localhost` y `turnoconsulta.localhost` resuelven correctamente al fallback de hostname desconocido. Las verticales se cubren mediante pruebas del resolver y build; queda pendiente repetir el smoke sobre `turnosalon.com` y `turnoconsulta.com` o un entorno local con hosts equivalentes.

No hubo emulador Android conectado para el recorrido visual 390/430 dp. El APK generado queda validado como artefacto de compilación, no como QA visual instalado.

## Siguiente paso

Repetir QA visual de TurnoSalón, TurnoConsulta y mobile Android con hosts/dispositivo reales. No se debe desplegar sin revisión explícita.