# Guía para agentes — Brand, themes y colores

## Estado vigente

- TurnoGestor es la marca madre SaaS.
- TurnoSalón es la vertical para salón, belleza, barbería, peluquería, estética, uñas, cejas, pestañas y depilación.
- TurnoConsulta es la vertical para consultas profesionales, salud, rehabilitación, kinesiología, psicología, nutrición, terapias, legal y veterinaria.
- Barberos.Fashion queda como legacy y compatibilidad. No debe volver a ser la marca visual principal nueva.

## Fuentes de verdad

Usar los resolvers compartidos existentes:

- `resolveBrandForProductProfile(productProfile)`;
- `resolveBrandTheme(productProfile)`;
- `resolveBrandForMarketingSite(siteId)`.

No duplicar clasificación de verticales en componentes. Marca y tema deben coincidir en `brandKey`.

## Reglas de color

No hacer reemplazos globales de colores ni reemplazar indiscriminadamente:

- `ink`;
- `copper`;
- `gold`;
- negro;
- dorado;
- `Barberos`;
- `Barberos.Fashion`.

El negro y dorado quedan como referencia legacy o premium, no como base dominante del producto nuevo.

Usar tokens semánticos:

- `primary`;
- `primarySoft`;
- `accent`;
- `secondaryAccent`;
- `background`;
- `surface`;
- `text`;
- `muted`;
- `border`.

Mantener separados los colores funcionales:

- `success`;
- `warning`;
- `danger`;
- `info`.

No usar colores de marca para reemplazar estados funcionales.

## Paletas vigentes

### TurnoGestor

- `primary`: `#073B46`
- `primarySoft`: `#DCECEE`
- `accent`: `#D8B57A`
- `secondaryAccent`: `#D7DEE8`
- `background`: `#F6F7F9`
- `surface`: `#FFFFFF`
- `text`: `#102A32`
- `muted`: `#66777C`
- `border`: `#E3DDD1`

### TurnoSalón

- `primary`: `#0A5963`
- `primarySoft`: `#DDF0EF`
- `accent`: `#D4AA73`
- `secondaryAccent`: `#D98A72`
- `background`: `#FAF3EA`
- `surface`: `#FFFFFF`
- `text`: `#102A32`
- `muted`: `#66777C`
- `border`: `#E8DED1`

### TurnoConsulta

- `primary`: `#5CA69D`
- `primarySoft`: `#E1F1EF`
- `accent`: `#0E4652`
- `secondaryAccent`: `#8CC7DE`
- `background`: `#F1F8F6`
- `surface`: `#FFFFFF`
- `text`: `#102A32`
- `muted`: `#66777C`
- `border`: `#D7E8E4`

## Contraste

- `#5CA69D` de TurnoConsulta no debe usarse con texto blanco normal si el contraste no alcanza.
- `#0E4652` funciona mejor como texto o acento fuerte.
- Champagne o dorado no debe usarse como texto principal sobre fondos claros.
- En fondos oscuros usar variante de logo de alto contraste.
- Revisar contraste de chips, badges y CTAs antes de cerrar una pantalla.

## Landing pública

La landing pública tiene dos capas:

1. branding propio de la cuenta;
2. fallback de plataforma o vertical.

Reglas:

- Si la cuenta tiene logo propio, usar logo propio.
- Si no tiene logo, usar fallback por vertical.
- El color configurado por la cuenta conserva prioridad en CTAs públicos.
- No sobrescribir `landingPrimaryColor` con el tema de plataforma.
- No volver a usar Barberos.Fashion como fallback visual nuevo.

## Qué superficies ya fueron migradas

- assets de marca;
- login mobile;
- registro mobile;
- `BFChip`;
- login web;
- registro web;
- onboarding web;
- landings comerciales;
- fallback de landing pública por perfil mínimo.

## Qué no migrar sin tanda explícita

No migrar en una tarea chica:

- dashboard operativo completo;
- Superadmin completo;
- pagos;
- Mercado Pago;
- Rebill;
- WhatsApp;
- emails transaccionales;
- Tailwind global;
- charts;
- quick action palettes de dominio;
- package id Android;
- rutas legacy;
- dominios legacy.

## Validaciones mínimas

Para cambios de brand o theme:

```bash
npm run build -w @barberos/shared
npx tsx --test packages/shared/src/product-profile.test.ts
npm run typecheck:mobile
npm run build -w @barberos/web
npm run build -w @barberos/landing
git diff --check
```

Si se toca API pública de landing:

```bash
npm run build -w @barberos/api
```

Si se toca icono o splash mobile:

```bash
npm run android:prod:apk -w @barberos/mobile
```

Validar visualmente:

- mobile 390 px;
- mobile 430 px;
- desktop;
- login;
- registro;
- onboarding;
- landing TurnoGestor;
- landing TurnoSalón;
- landing TurnoConsulta;
- landing pública con logo propio;
- landing pública sin logo.

## Riesgos conocidos

- Los SVG de assets iniciales pueden ser wrappers con PNG embebido, no vectores reales.
- La suite pública API completa tuvo un fallo externo multi-Sucursal 76/77 en una tanda previa; no mezclarlo con BrandTheme.
- No hacer cambios globales de Tailwind sin revisar impacto en operación, Superadmin y pagos.

## Referencias

- [ADR-006 — Temas verticales y branding de cuenta](./decisiones/ADR-006-temas-verticales-y-branding-de-cuenta.md).
- [Línea 17 — Assets de marca TurnoGestor](./lineas-de-trabajo/17-brand-assets-turnogestor.md).
- [Línea 18 — Temas de marca verticales](./lineas-de-trabajo/18-temas-marca-verticales.md).
- [Estado y próximo paso](./10-estado-y-proximo-paso.md).