# Línea 03 — Especialidad como configuración de cuenta

Estado: **EN VALIDACIÓN**

Rama: `agent/account-specialty-profile`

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
6. Login, refresh y `/auth/me` serializan el perfil resuelto.

## Compatibilidad

- URLs y registros existentes sin `site` o `specialty` continúan siendo válidos.
- Una especialidad desconocida o inactiva impide crear la cuenta y no deja `Usuario`, `Cuenta` ni atribución parcial.
- Los consumidores web pueden tolerar temporalmente una API anterior que todavía no devuelva `productProfile`.
- La migración es aditiva y la relación usa `ON DELETE SET NULL`.

## Fuera de alcance

- selector o cambio de especialidad desde la UI;
- terminología cliente/paciente;
- presets de servicios o duración;
- módulos y navegación adaptativos;
- constructor de formularios;
- recursos clínicos o visuales;
- cambios de onboarding.

## Pruebas de aceptación

- especialidad activa: se vincula a la cuenta y aparece en registro, refresh y `/auth/me`;
- slug desconocido: `422` y rollback de usuario y cuenta;
- especialidad o área inactiva: `422` y rollback de usuario y cuenta;
- registro sin slug: cuenta general sin elección automática;
- aislamiento: una cuenta no hereda la especialidad de otra;
- compatibilidad: las URLs sin el nuevo parámetro y los consumidores anteriores siguen funcionando.

## Validación técnica requerida antes de integrar

1. `prisma format` y `prisma generate`.
2. Build de `@barberos/shared`.
3. Build de API.
4. Pruebas enfocadas de registro y atribución.
5. Pruebas compartidas de construcción y lectura de URLs.
6. Build web y landing si cambió la propagación de parámetros.

Si el entorno de un agente no permite instalar o reutilizar dependencias, debe publicar la rama como borrador, registrar exactamente qué comandos faltaron y no declarar el slice listo para merge.

## Siguiente slice, después de integrar

Definir un `ResolvedProductProfile` más rico y centralizado que pueda resolver terminología, módulos, acciones rápidas y presets sin distribuir condicionales por hostname o especialidad en las pantallas.

## Regla de mantenimiento para agentes

Todo agente que cambie adquisición, cuenta, sesión o catálogo debe actualizar este archivo si altera decisiones, alcance, compatibilidad, pruebas o siguiente paso. El commit de código y el de documentación deben referirse al mismo slice; no se marcan tareas como completas sólo por existir en una rama.
