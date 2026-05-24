# Evaluacion General Del Sistema - 2026-05-24

## Alcance

Esta evaluacion toma como base el estado actual del monorepo y se concentra en los cuatro componentes principales:

- `apps/api`
- `apps/web`
- `apps/landing`
- `packages/shared`

La evaluacion esta fundamentada en la estructura real del repo, scripts de build, rutas, superficie de test visible y piezas criticas revisadas durante el trabajo reciente.

## Resumen Ejecutivo

El sistema tiene una base tecnica buena para seguir creciendo: contratos compartidos, separacion por workspaces, dominio de negocio ya modelado en backend y una consola Superadmin con capacidades operativas reales. El punto mas fuerte hoy es `api`, seguido por `shared` como capa de contratos.

El principal limite actual no esta en funcionalidad faltante sino en tres frentes concretos:

1. `web` concentra demasiada logica de estados, roles y navegacion en paginas grandes, lo que aumenta regresiones de UX y permisos.
2. La politica de seguridad para Superadmin todavia no esta completamente enforced en login, aunque la infraestructura de 2FA ya existe.
3. La operacion de produccion sigue dependiendo de convenciones de entorno y empaquetado que no siempre quedan expresadas de forma unica ni autoexplicativa.

## Hallazgos Por Componente

### API

#### Fortalezas

- La inicializacion del servidor en `apps/api/src/server.ts` es clara y mantiene un punto unico para CORS, JWT, uploads, errores y registro de rutas.
- El backend ya cubre dominios de negocio reales: auth, sucursales, turnos, ventas, compras, inventario, backups, referidos, Mercado Pago, landing publica y sistema.
- La superficie de tests visible es buena para un SaaS de esta etapa: hay al menos 22 tests focalizados en `apps/api/src/**/*.test.ts`.
- El uso de `packages/shared` evita desalineaciones basicas entre frontend y backend para roles, 2FA, planes, landing y referral flows.
- La resolucion reciente de secrets y configuraciones sensibles muestra una direccion correcta: `JWT_SECRET` y `SYSTEM_SECRET_ENCRYPTION_KEY` quedan solo en entorno, mientras SMTP y Mercado Pago usan configuracion cifrada con fallback controlado.

#### Debilidades

- Parte de la operacion sigue dependiendo de heuristicas de entorno y archivos presentes en runtime. Esto se vio en `system-version.service.ts` y en la carga de `.env.production`.
- Hay bastante responsabilidad concentrada en `system.ts`, `auth.ts` y servicios de sistema. Eso vuelve facil que cambios de seguridad o de operaciones terminen mezclando concerns.
- El prebuild y pretest ejecutan `prisma generate` y `shared build` siempre. Es correcto, pero el ciclo puede crecer mucho a medida que aumente la suite.

#### Evaluacion

`api` es hoy el componente mas maduro del sistema. El siguiente salto no deberia ser agregar muchas features nuevas sin antes cerrar enforcement de politicas y endurecer observabilidad/runtime.

### Web

#### Fortalezas

- `apps/web/src/App.tsx` tiene un mapa centralizado de rutas, gates y entry points. Eso facilita entender el comportamiento global.
- La separacion entre zonas operativas, onboarding, configuracion y sistema esta razonablemente clara.
- La consola Superadmin ya permite administrar cuentas, variables de entorno, backups, alertas, auditoria y versiones.
- La UI ya contempla modos de sesion complejos: Owner, Superadmin puro e impersonacion.

#### Debilidades

- La cobertura automatizada visible es baja: solo aparece `apps/web/src/App.test.tsx`.
- El build produce un chunk principal de mas de `1.2 MB` minificado, con warning explicito de Vite sobre code splitting.
- Hay componentes/paginas muy grandes, especialmente `ConfiguracionPage.tsx`, que concentran demasiada logica de roles, formularios, seguridad, landing, sucursales, plan y reservas publicas.
- El manejo de contexto de rol en frontend esta distribuido entre `useAuth`, `App.tsx`, `AppLayout.tsx` y paginas concretas. Funciona, pero ya mostro sintomas de deriva de UX entre Superadmin y Owner.

#### Evaluacion

`web` es el componente que mas valor entrega al usuario hoy, pero tambien el que mas deuda de mantenibilidad acumula. El proximo esfuerzo deberia enfocarse menos en sumar pantallas y mas en modularizar y estabilizar comportamientos por rol.

### Landing

#### Fortalezas

- La landing publica tiene separacion visual por secciones y un `App.tsx` muy simple de entender.
- Reutiliza al menos parte de la semantica de `shared` para referral/registro.
- Tiene build independiente y entrada separada en el workspace.

#### Debilidades

- No hay tests visibles en `apps/landing`.
- La app parece estar orientada a contenido estatico y marketing, pero sin una capa clara de validacion automatica de regresiones visuales o funcionales.
- Su version de runtime dependia del empaquetado de archivos de metadata, lo que revelo fragilidad operativa en produccion.

#### Evaluacion

`landing` no parece ser hoy el cuello de botella del producto, pero esta sub-instrumentada. Conviene mantenerla simple, testeable y desacoplada, sin convertirla en otro frontend complejo sin coverage.

### Shared

#### Fortalezas

- `packages/shared` cumple un rol muy sano: enums, schemas y helpers transversales.
- Tiene tests focalizados (`public-landing.test.ts`, `referral-funnel.test.ts`).
- Ayuda a que `api`, `web` y `landing` compartan semantica de negocio.

#### Debilidades

- `packages/shared/src/index.ts` ya concentra mucho contenido en un solo archivo grande.
- A medida que se sigan agregando dominios, ese archivo se va a volver un punto de friccion para mantenimiento, revisiones y merges.

#### Evaluacion

`shared` va en la direccion correcta, pero ya pide una modularizacion por dominio antes de crecer mas.

## Prioridades Recomendadas

### Prioridad 1 - Seguridad Aplicada, No Solo Disponible

Seguiria por cerrar enforcement real de 2FA obligatorio para Superadmin.

Fundamento:

- La base tecnica ya existe.
- La UI ya puede advertir y dirigir al flujo.
- El gap actual es de politica aplicada, no de feature ausente.
- Superadmin concentra acceso a sistema, backups, variables de entorno, auditoria y cuentas.

Mejoras concretas:

- bloquear login exitoso de `SUPERADMIN` si no tiene 2FA activo
- definir politica de excepcion/controlada para bootstrap inicial
- registrar en auditoria los intentos bloqueados por politica de 2FA
- decidir si el segundo factor obligatorio debe ser solo `TOTP` o si `EMAIL` queda permitido como contingencia

### Prioridad 2 - Modularizacion Del Frontend Operativo

Seguiria por extraer logica grande de `ConfiguracionPage.tsx` y otras paginas con demasiadas responsabilidades.

Fundamento:

- ya hubo regresiones y ajustes recientes por mezcla de modos `Owner`/`Superadmin`
- el costo de tocar permisos o navegacion va a seguir subiendo
- la baja cobertura del frontend aumenta el riesgo de romper UX sin enterarse

Mejoras concretas:

- separar `ConfiguracionPage` por subpantallas reales o contenedores por dominio
- centralizar reglas de visibilidad por rol en helpers dedicados
- agregar tests de navegacion/gates para `Superadmin`, `Owner`, `impersonation`
- introducir code splitting por seccion grande del panel

### Prioridad 3 - Produccion Mas Determinista

Seguiria por simplificar convenciones de entorno y despliegue.

Fundamento:

- hubo dudas reales sobre que `.env` se carga
- el endpoint de versiones revelo dependencia en archivos no siempre presentes en la imagen
- ya aparecio confusion entre configuracion de host, contenedor y runtime

Mejoras concretas:

- definir una unica fuente canonica de entorno para produccion
- documentar formalmente precedencia de variables
- inyectar `GIT_SHA`, `BUILD_DATE` y `APP_VERSION` en build/deploy de forma explicita
- evitar depender de `package.json` empaquetados para diagnostico de release

### Prioridad 4 - Observabilidad Operativa Del Sistema

Seguiria por consolidar alertas, estado y trazabilidad tecnica.

Fundamento:

- ya existe un panel de sistema valioso
- falta convertirlo en un lugar mas accionable y menos diagnostico manual

Mejoras concretas:

- agregar estado de enforcement de 2FA Superadmin
- agregar semaforo de configuracion critica: `JWT_SECRET`, `SYSTEM_SECRET_ENCRYPTION_KEY`, SMTP, Mercado Pago
- mejorar versionado tecnico con commit/build siempre presentes
- registrar warnings operativos persistentes y no solo renderizados en UI

### Prioridad 5 - Cobertura Del Web Y Landing

Seguiria por subir cobertura en `web` y `landing` antes de seguir ampliando complejidad funcional.

Fundamento:

- `api` ya tiene una base de tests razonable
- `web` tiene mucha logica de negocio con muy poca cobertura visible
- `landing` no muestra tests visibles

Mejoras concretas:

- tests de gates de rutas
- tests de `useAuth` para modos `Superadmin`, `Owner`, `impersonation`
- tests de flujos de seguridad y banners de enforcement
- al menos smoke tests para landing y registro con referral

## Recomendaciones Arquitectonicas Concretas

### API

- separar mas claramente rutas de sistema, seguridad y configuracion sensible
- consolidar un modulo de diagnostico/runtime para env, build y versionado
- formalizar politicas de seguridad como funciones reutilizables, no checks dispersos

### Web

- extraer `ConfiguracionPage` en modulos: `SecuritySettings`, `BranchSettings`, `PlanSettings`, `LandingSettings`
- extraer una capa de `session-mode helpers` para evitar que la UI mezcle `platform role`, `effective role` e `impersonation`
- aplicar lazy loading a secciones pesadas del panel administrativo

### Landing

- mantenerla deliberadamente simple
- cubrir registro/referral y render base con tests
- evitar meter logica SaaS compleja que ya vive en `web`

### Shared

- partir `index.ts` por dominios: auth, plans, referrals, public landing, permissions, payments
- mantener un barrel final, pero con archivos internos chicos

## Riesgos Si No Se Atiende Esto

- mayor probabilidad de regressions de UX por rol en frontend
- dificultad creciente para evolucionar Superadmin sin romper Owner
- despliegues con diagnostico ambiguo de version y entorno
- deuda de seguridad: 2FA disponible pero no exigido donde mas importa
- build del frontend cada vez mas pesado y costoso de mantener

## Señales Positivas Reales Del Estado Actual

- builds recientes de `api` y `web` estan pasando
- el repo ya tiene documentacion operativa y funcional en `docs/`
- el backend muestra disciplina de contratos y pruebas focalizadas
- ya existe una base util de panel de sistema para administracion del SaaS

## Recomendacion Final

Si hubiese que elegir una secuencia concreta para continuar sin dispersarse, seguiria este orden:

1. enforcement real de 2FA para Superadmin en login
2. modularizacion de `ConfiguracionPage` y reglas de modo de sesion
3. simplificacion y documentacion unica de entorno/despliegue de produccion
4. code splitting y tests de `web`
5. modularizacion de `packages/shared`

Eso mejora seguridad, baja riesgo de regresion, y hace mas barato seguir agregando producto.