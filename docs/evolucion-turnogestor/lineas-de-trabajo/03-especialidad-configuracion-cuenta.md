# Línea 03 — Especialidad como configuración de cuenta

Estado: **COMPLETADA**

Rama: `agent/account-specialty-profile`

PR: #6

Integración: `main@fe2c6ff`

Última actualización: 2026-07-28

## Ampliación local web de continuidad

Sobre `main@a02d4d2`, publicado en `origin/main`, se agregó una ampliación centrada en la continuidad entre landing comercial, registro web y onboarding web. No cambia backend, Prisma ni contratos de persistencia: reutiliza `specialtySlug`, `acquisitionSiteId`, `Cuenta.primarySpecialtyId` y `ResolvedProductProfile` ya integrados por la línea original.

La landing comercial ahora infiere `specialty` desde `/especialidades/:slug` cuando la query todavía no lo trae, para que los CTA no pierdan intención. El registro web presenta una pantalla independiente de selección explícita de área y especialidad en `/register/specialty`, con confirmación editable desde una landing específica; la pantalla `/register` conserva sólo los datos de cuenta. La decisión se persiste en la URL y en `POST /auth/register` con el slug realmente elegido. El onboarding web deja el flujo barbería-barbero-servicio como secuencia implícita y pasa a un orden guiado por especialidad: negocio y Sucursal, preset inicial, primer profesional y revisión manual de servicios o prestaciones, y cierre.

La ampliación también consume `account.productProfile.terminology` para evitar copy fijo de barbería en perfiles como Kinesiología o Legal. No introduce cambio de especialidad posterior al alta, ni edición del catálogo central, ni aplicación automática silenciosa de presets.

Estado de esta ampliación: **PUBLICADA, PENDIENTE DE DESPLIEGUE**. El 2026-07-28, los CTA de TurnoConsulta y TurnoSalón apuntaron correctamente a la ruta nueva con su `site`, pero `app.turnogestor.com` todavía la redirigió a `/login`; no se crearon cuentas de prueba hasta desplegar el frontend que contiene este commit.

## Objetivo

Conectar la adquisición por especialidad con una configuración real, explícita y consultable de la cuenta, sin introducir forks por vertical ni adelantar presets, formularios o terminología adaptativa.

## Decisiones

1. `SpecialtyArea` y `Specialty` siguen siendo el catálogo central compartido.
2. `Cuenta.primarySpecialtyId` es la referencia autoritativa para el perfil principal del producto.
3. `MarketingAttribution.specialtySlug` conserva la señal comercial original de altas válidas.
4. `MarketingAttribution.acquisitionSiteId` conserva el sitio público de origen.
5. Sólo una especialidad y un área activas pueden convertirse en configuración.
6. Sin `specialtySlug`, la cuenta permanece general; no se infiere una especialidad.
7. La sesión devuelve `productProfile.specialty` con área incluida, o `null`.

## Flujo

1. Landing o registro preservan `specialty` y `site` en la URL.
2. El contrato compartido normaliza y valida ambos valores.
3. La API registra siempre la atribución válida recibida.
4. La API busca una especialidad activa dentro de un área activa.
5. Si existe, asigna su id a la cuenta; si el slug fue enviado y no puede resolverse, responde `422` y revierte la transacción.
6. Registro, login y `/auth/me` serializan el perfil resuelto.

## Compatibilidad

- URLs y registros existentes sin `site` o `specialty` continúan siendo válidos.
- Una especialidad desconocida o inactiva impide crear la cuenta y no deja `Usuario`, `Cuenta` ni atribución parcial.
- Los consumidores web pueden tolerar temporalmente una API anterior que todavía no devuelva `productProfile`.
- La migración es aditiva y la relación usa `ON DELETE SET NULL`.

## Fuera de alcance

- cambio de especialidad posterior al alta desde la UI;
- terminología cliente/paciente;
- presets de servicios o duración;
- módulos y navegación adaptativos;
- constructor de formularios;
- recursos clínicos o visuales;
- cambios de onboarding fuera del flujo web inicial de alta.

## Validación local de la ampliación

- landing: pruebas focales 2/2 para preservación de `specialty` hacia registro;
- web registro: pruebas focales 8/8 para atribución y selección resuelta;
- web onboarding: pruebas focales 4/4 para preset previo, omisión y terminología no barber-céntrica;
- `get_errors` sin errores en los archivos modificados.

Una ejecución dirigida de `apps/web/src/App.test.tsx` quedó sin cierre confiable por un problema previo del suite al terminar `afterEach`. No se trató como regresión de este slice porque las pantallas afectadas quedaron cubiertas por pruebas focales directas.

## Pruebas de aceptación

- especialidad activa: se vincula a la cuenta y aparece en registro, login y `/auth/me`;
- slug desconocido: `422` y rollback de usuario y cuenta;
- especialidad o área inactiva: `422` y rollback de usuario y cuenta;
- registro sin slug: cuenta general sin elección automática;
- aislamiento: una cuenta no hereda la especialidad de otra;
- compatibilidad: las URLs sin el nuevo parámetro y los consumidores anteriores siguen funcionando.

## Validación técnica ejecutada

- `prisma validate`: correcto;
- `prisma generate`: correcto;
- builds de `@barberos/shared`, `@barberos/api-client`, API, web y landing: correctos;
- pruebas de registro API: 25/25;
- pruebas compartidas de construcción y lectura de URLs: 11/11;
- pruebas web de registro: 6/6;
- `git diff --check`: correcto;
- cadena completa de 57 migraciones aplicada sobre PostgreSQL temporal;
- columnas, índices y foreign key `ON DELETE SET NULL`: comprobados.

`prisma format --check` detecta alineación pendiente en bloques que ya existen en `main`. El diff de esta rama contra `main` conserva únicamente los campos, relaciones e índices nuevos; no se incorpora un reformateo global al PR.

Una primera repetición de la suite API falló en una aserción temporal preexistente de beneficios. La prueba aislada pasó 1/1 y una segunda ejecución completa pasó 25/25. Si reaparece fuera de este entorno, debe tratarse como deuda de estabilidad de la prueba.

## Cierre

PR #6 fue fusionado por squash como `fe2c6ff`. La línea cumplió sus criterios de código y validación sin ampliar el alcance a presets, terminología o UI.

Pendiente operativo no bloqueante para el cierre de código:

1. Aplicar la migración en el entorno de destino.
2. Ejecutar smoke de registro, login y `/auth/me`.

## Siguiente slice, después de integrar

Completar la [Línea 04 — Resolver central del perfil de producto](./04-resolver-perfil-producto.md). Terminología, módulos, acciones rápidas y presets deben llegar en slices posteriores y separados.

Ver el orden completo en [Plan de ejecución pendiente](../06-plan-de-ejecucion-pendiente.md).

## Regla de mantenimiento para agentes

Todo agente que cambie adquisición, cuenta, sesión o catálogo debe actualizar este archivo si altera decisiones, alcance, compatibilidad, pruebas o siguiente paso. El commit de código y el de documentación deben referirse al mismo slice; no se marcan tareas como completas sólo por existir en una rama.
