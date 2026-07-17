# ADR-001 — Núcleo único y verticales configurables

Estado: **ACEPTADA**

Fecha: 2026-07-17

## Contexto

BarberOS nació para barberías, peluquerías y estética. El nuevo modelo busca atender más especialidades mediante TurnoGestor, TurnoSalón y TurnoConsulta.

Crear aplicaciones separadas por vertical aumentaría duplicación, soporte, despliegues, inconsistencias y costo de mantenimiento para una operación sostenida principalmente por una persona.

## Decisión

- TurnoGestor será el núcleo técnico y comercial de plataforma.
- TurnoSalón y TurnoConsulta serán verticales configuradas sobre el mismo núcleo.
- Se compartirán backend, cuenta, suscripción, tenancy y dominios operativos.
- Marca, terminología, presets, módulos, acciones y contenido podrán variar.
- Barberos.Fashion conservará compatibilidad durante la transición.
- No se realizarán forks por especialidad.

## Alternativas descartadas

### Una aplicación por vertical

Descartada por duplicación de código, bugs, despliegues y evolución.

### Generalizar todos los modelos inmediatamente

Descartada por riesgo de migración y bajo valor visible frente al costo.

### Mantener exclusivamente la marca Barberos

Descartada porque limita la expansión y genera fricción para otras especialidades.

## Consecuencias

Positivas:

- mayor reutilización;
- una sola operación;
- especialidades agregables mediante configuración;
- aprendizaje acumulativo entre verticales.

Costos:

- necesidad de contratos de configuración claros;
- disciplina en componentes y terminología;
- compatibilidad temporal con nombres legacy;
- mayor importancia de permisos y privacidad al entrar en consultas.

## Revisión

Revisar únicamente si una vertical demuestra requisitos técnicos incompatibles con el núcleo, con evidencia de usuarios, seguridad, regulación o escala.
