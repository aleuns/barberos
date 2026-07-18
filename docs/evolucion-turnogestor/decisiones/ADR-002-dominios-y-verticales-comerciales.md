# ADR-002 — Dominios y verticales comerciales

Estado: **ACEPTADA**

Fecha: 2026-07-18

## Contexto

El producto nació como BarberOS/Barberos.Fashion para salones y barberías. El cambio de modelo busca vender un único sistema configurable por áreas y especialidades, con entradas comerciales específicas, sin mantener aplicaciones o backends separados.

Hoy no existen cuentas de clientes que requieran una migración de datos o compatibilidad comercial progresiva. Por eso se prioriza velocidad y coherencia del nuevo modelo.

## Decisión

- **TurnoGestor** es la plataforma general, el núcleo tecnológico y el catálogo completo.
- **TurnoSalón** es la vertical de peluquería, barbería, estética y bienestar.
- **TurnoConsulta** es la vertical de salud, salud mental, rehabilitación y servicios profesionales de consulta.
- **Barberos.Fashion** pasa a ser dominio legado y debe redirigir a TurnoSalón.
- Los tres sitios usan la misma aplicación de landing y la misma API.
- La identidad del sitio se resuelve por hostname mediante un registro central en `packages/shared/src/public-sites.ts`.
- Los endpoints públicos de especialidades se filtran por el sitio solicitado.
- Cada especialidad tiene un dominio canónico según su área.
- El sitemap de cada vertical sólo publica las especialidades que le corresponden.
- El sitemap de TurnoGestor funciona como hub general y no duplica las URLs canónicas de las verticales.

## Mapeo vigente

| Sitio | Dominio | Áreas públicas iniciales |
|---|---|---|
| TurnoGestor | turnogestor.com | catálogo general |
| TurnoSalón | turnosalon.com | estetica-y-bienestar |
| TurnoConsulta | turnoconsulta.com | salud, salud-mental, rehabilitacion, legal |
| Legado | barberos.fashion | redirección a turnosalon.com |

El área `legal` dentro de TurnoConsulta es una asignación comercial inicial y puede revisarse con evidencia de mercado sin cambiar la arquitectura.

## Consecuencias

- No se crean forks por vertical.
- Las nuevas verticales se agregan al registro central y no mediante condicionales dispersos.
- Los nombres técnicos heredados, como `@barberos/shared` o `barberiaId`, no se renombran en esta fase.
- El frontend estático base sigue teniendo metadata inicial de TurnoGestor; la metadata por host se corrige en runtime. Las tarjetas sociales estáticas exactas por dominio quedan como mejora posterior.
- El dominio público de cada cuenta todavía no se redefine porque no existen cuentas activas y no es necesario para lanzar las verticales.

## Criterio de cambio

Modificar este reparto requiere actualizar en el mismo cambio:

1. este ADR;
2. `packages/shared/src/public-sites.ts`;
3. pruebas de resolución por host y sitemap;
4. el checkpoint `10-estado-y-proximo-paso.md`.
