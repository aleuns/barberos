# ADR-006 - Temas verticales y branding de cuenta

Estado: **ACEPTADA**

Fecha: 2026-07-30

## Contexto

TurnoGestor, TurnoSalón y TurnoConsulta comparten plataforma, pero requieren identidad cromática consistente en mobile, accesos web y landings. Cada cliente puede además configurar `landing.primaryColor` para su landing pública. Reemplazar globalmente la paleta web operativa mezclaría esta identidad comercial con componentes sin consumidor vertical y elevaría el riesgo de regresiones.

## Decisión

1. `BrandTheme` en `packages/shared` es la fuente de verdad de tema por vertical.
2. El tema se resuelve desde el perfil de producto o desde el sitio comercial, usando una clasificación única de marca.
3. `onPrimary` es parte de cada tema; TurnoConsulta usa texto oscuro sobre su primario verde.
4. La landing pública puede usar el perfil público mínimo como fallback visual.
5. `landing.primaryColor` de la cuenta sigue siendo un override para CTAs de su landing pública, no reemplaza el tema vertical de la plataforma.
6. La primera migración se limita a flujos de acceso, onboarding, mobile y landings. El panel operativo web, sidebar y Superadmin permanecen fuera hasta contar con componentes compartidos y una línea específica.

## Consecuencias

- todos los clientes reutilizan las mismas reglas de clasificación y paletas semánticas;
- los estados funcionales continúan independientes de los colores de marca;
- la API pública expone sólo slugs de área y especialidad necesarios para el fallback, sin filtrar el perfil completo;
- futuras superficies deben consumir el contrato semántico o justificar explícitamente una excepción;
- no cambia la frontera tenant, los IDs legacy ni la configuración de branding por cuenta.

## No decidido aquí

- recolor global del panel operativo o Superadmin;
- editor de paleta por vertical o por cuenta;
- cambios de permisos, Prisma, migraciones o infraestructura;
- identidad de campañas externas o producción de assets nuevos.