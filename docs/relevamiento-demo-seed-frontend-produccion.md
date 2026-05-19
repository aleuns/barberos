# Relevamiento demo/seed frontend y producción real

## Resumen

El frontend tenía dos exposiciones claras de datos demo:

- la landing pública mostraba textos visibles con `Seed`;
- la web interna exponía una pantalla técnica de `Smoke Login` con contraseña hardcodeada y usuarios demo visibles.

El criterio correcto para producción real es separar cuatro ambientes:

- `development`
- `staging`
- `demo`
- `production`

La landing pública debe verse comercial y profesional. Los accesos técnicos demo no deben quedar visibles ni accesibles en producción real.

## Archivos relevados

| Archivo | Referencias encontradas | Riesgo | Aplica a | Recomendación |
| --- | --- | --- | --- | --- |
| `apps/landing/src/components/HeroSection.tsx` | `Barbero Seed`, `Cliente Seed Multi Active` y variantes | Medio | landing, datos demo | reemplazar textos visibles por nombres ficticios profesionales |
| `apps/web/src/pages/SmokeLoginPage.tsx` | contraseña hardcodeada, emails `seed.*`, título `Smoke Login` | Alto | smoke login, seguridad | dejarlo solo para development/staging y quitar contraseña hardcodeada del bundle |
| `apps/web/src/App.tsx` | ruta `/smoke-login` | Alto | rutas, seguridad | proteger por flag de entorno |
| `apps/web/src/pages/LoginPage.tsx` | link visible a `/smoke-login` | Alto | rutas, seguridad | mostrar solo con flag explícita |
| `apps/api/prisma/seed.ts` | nombres internos y visibles `Seed`, emails `seed.*`, cleanup por prefijo | Alto | seed demo, seguridad | separar demo interno de lo visible y bloquear en producción |
| `docs/usuarios-prueba.md` | documenta usuarios seed, clave común y smoke login | Medio | docs demo | mantener como documentación interna de desarrollo, no de producción |
| `.env.example` | no distinguía explícitamente `VITE_APP_ENV` ni flags de smoke/demo | Medio | env frontend/backend | agregar flags y separar ambientes |

## Referencias encontradas

| Referencia | Archivo | Línea aproximada | Riesgo | Nota |
| --- | --- | --- | --- | --- |
| `Barbero Seed` | `apps/landing/src/components/HeroSection.tsx` | 15 | exposición visible técnica | ya reemplazado por nombre ficticio |
| `Cliente Seed Multi Active` | `apps/landing/src/components/HeroSection.tsx` | 19-38 y 198 | exposición visible técnica | ya reemplazado por nombres ficticios |
| `const smokePassword = 'SeedBarber2026!'` | `apps/web/src/pages/SmokeLoginPage.tsx` | 6 | credencial demo dentro del frontend | eliminado |
| `Smoke Login` visible | `apps/web/src/pages/SmokeLoginPage.tsx` | 80 | lenguaje técnico visible | rebajado a acceso técnico interno |
| link a `/smoke-login` | `apps/web/src/pages/LoginPage.tsx` | 97-104 | acceso técnico visible desde login | ahora protegido por flag |
| ruta `/smoke-login` | `apps/web/src/App.tsx` | 149 | acceso técnico directo | ahora protegida por flag |
| emails `seed.*@barberos.fashion` | `apps/web/src/pages/SmokeLoginPage.tsx` | 13-51 | identidad demo visible | quedan solo en modo técnico dev/staging |
| cleanup por `startsWith('seed.')` | `apps/api/prisma/seed.ts` | 146-169 | limpieza por patrón amplio | sigue siendo riesgo a tratar en backend |

## Riesgo por área

### Landing

Riesgo anterior:

- la demo pública mostraba nombres claramente técnicos y atados al seed.

Estado luego del ajuste mínimo:

- los textos visibles quedaron reemplazados por nombres ficticios realistas;
- la landing ya no muestra `Seed` en la UI principal relevada.

### Smoke login

Riesgo anterior:

- estaba enlazado desde `/login` en desarrollo;
- la contraseña común estaba hardcodeada y visible;
- la ruta era técnica, no comercial;
- la página exponía usuarios demo concretos.

Estado luego del ajuste mínimo:

- la pantalla queda habilitada solo si `VITE_ENABLE_SMOKE_LOGIN=true`;
- además se restringe a `development` o `staging` mediante `VITE_APP_ENV`;
- ya no muestra ni hardcodea la contraseña demo dentro del componente;
- sigue sirviendo como acceso técnico para testing interno.

### Datos demo

Riesgo actual remanente:

- el backend sigue usando `seed.*`, `seed-` y nombres `Seed ...` en `apps/api/prisma/seed.ts`;
- eso no queda visible públicamente si el smoke login está deshabilitado, pero sigue siendo una convención técnica frágil.

## Comportamiento propuesto por ambiente

### `development`

- `SmokeLoginPage` permitida si `VITE_ENABLE_SMOKE_LOGIN=true`.
- seed demo permitida.
- datos demo visibles aceptables.

### `staging`

- `SmokeLoginPage` permitida si `VITE_ENABLE_SMOKE_LOGIN=true`.
- seed demo permitida con confirmación operativa.
- datos demo visibles aceptables.

### `demo`

- no usar `SmokeLoginPage` técnica;
- usar en el futuro una `DemoLoginPage` comercial separada si se necesita;
- no mostrar contraseñas;
- usuarios demo controlados.

### `production`

- `SmokeLoginPage` deshabilitada;
- `VITE_ENABLE_SMOKE_LOGIN=false` por defecto;
- landing sin `Seed` ni `Smoke` visibles;
- no contraseñas hardcodeadas en frontend;
- no usuarios demo visibles salvo modo demo comercial explícito.

## Variables de entorno sugeridas

### Frontend

```env
VITE_APP_ENV=development|staging|demo|production
VITE_ENABLE_SMOKE_LOGIN=false
VITE_ENABLE_PUBLIC_DEMO_LOGIN=false
```

### Backend

```env
APP_ENV=development|staging|demo|production
ALLOW_PRODUCTION_DEMO_SEED=false
BACKUP_CONFIRMED=false
```

Nota de vigencia:

- `ENABLE_DEMO_LOGIN` ya no debe recomendarse como variable operativa actual.
- Para frontend demo, usar `VITE_ENABLE_PUBLIC_DEMO_LOGIN` y `VITE_ENABLE_SMOKE_LOGIN` segun corresponda.
- Para seeds demo, usar `DEMO_PASSWORD` junto con `ALLOW_PRODUCTION_DEMO_SEED` y `BACKUP_CONFIRMED` cuando aplique.

## Seed demo

### Estado actual

`apps/api/prisma/seed.ts` usa internamente:

- slugs `seed-*`;
- emails `seed.*@barberos.fashion`;
- nombres visibles `Seed ...`;
- cleanup por prefijo.

### Recomendación

Internamente, dejar una marca segura y explícita para demo. Ejemplos:

- `demo-inicial`
- `demo-profesional-activa`
- `demo-multi-sucursal`
- `demo-pago-pendiente`
- `demo-periodo-gracia`
- `demo-suspendida`

Para datos visibles, usar nombres comerciales ficticios:

- Barbería Don Mateo
- Corte Norte
- La Navaja Club
- Barbería Central
- Distrito Barbero

### Recomendación futura de modelo

Si se hace migración más adelante:

- `isDemo Boolean @default(false)`
- `demoKey String?`
- `demoScenario String?`

Si no se modifica schema ahora:

- usar slugs demo exactos y no limpiezas por `startsWith` amplios;
- documentar esa limitación.

## Acciones obligatorias antes de producción real

- mantener `VITE_ENABLE_SMOKE_LOGIN=false`;
- mantener `VITE_APP_ENV=production`;
- no mostrar link a smoke login en `/login`;
- no dejar contraseña demo hardcodeada en frontend;
- no dejar textos visibles `Seed` en landing pública;
- no ejecutar seed demo en deploy normal;
- no mezclar cuentas demo con cuentas reales sin marca interna.

## Acciones opcionales para entorno demo comercial

- crear una `DemoLoginPage` separada de la pantalla técnica;
- usar cuentas demo controladas y no técnicas;
- ocultar emails reales de demo al visitante;
- montar copy comercial y escenarios de barberías ficticias realistas.

## Riesgos abiertos

- `apps/api/prisma/seed.ts` todavía mezcla marca técnica y datos demo visibles;
- `docs/usuarios-prueba.md` sigue conteniendo contraseña y usuarios demo internos, lo cual es aceptable solo como documentación de desarrollo;
- no existe todavía una `DemoLoginPage` comercial separada;
- la imagen `barbero-seed.svg` sigue usando nombre técnico interno, aunque ya no se muestra como texto al usuario.

## Resultado del ajuste mínimo aplicado

- se removieron textos visibles `Seed` de la landing relevada;
- `SmokeLoginPage` quedó protegida por flag de entorno;
- en producción real no debe quedar accesible por defecto;
- la contraseña demo dejó de estar hardcodeada y visible en la UI;
- se agregaron flags sugeridas a `.env.example`.
