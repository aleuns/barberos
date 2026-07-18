# Estado y próximo paso

Última actualización: 2026-07-18

Estado general: **FUNDACIÓN UI EN VALIDACIÓN**

## Hechos confirmados de producto e infraestructura

- TurnoGestor, TurnoSalón y TurnoConsulta funcionan en producción como entradas comerciales de una sola plataforma.
- Cada dominio publica canonical, `robots.txt` y sitemap propios.
- Barberos.Fashion redirige hacia la vertical o superficie correspondiente.
- No hay cuentas activas que requieran migración progresiva de datos.
- TurnoGestor es el núcleo y catálogo general; TurnoSalón y TurnoConsulta son verticales comerciales, no forks.

## Hechos implementados en la línea activa

- `packages/ui-foundation` centraliza tokens, temas, nombres de iconos y contratos de acciones rápidas sin compartir JSX.
- React Native resuelve el código fuente del paquete sin depender de `dist` mediante el campo y la condición `react-native`.
- los tres temas mantienen el mismo contrato semántico;
- las combinaciones cromáticas principales están cubiertas por tests de contraste AA;
- mobile adapta el tema TurnoSalón sin eliminar los componentes BF existentes;
- `BFIcon` exige implementación exhaustiva para cada `IconName`;
- `BFQuickActionRail` tiene un consumidor real en `HomeTodayScreen`;
- Nueva venta se habilita con la política compartida `sales`, sin duplicar roles;
- los handlers de acciones de Home son exhaustivos por identificador.

## Validación ejecutada

- build TypeScript de `packages/ui-foundation`: correcto;
- tests del paquete: 4 de 4 correctos;
- smoke de resolución de consumidor con condición `react-native`: correcto;
- typecheck focal estricto de tokens, icono y rail mobile: correcto;
- transpilación TSX focal de Home: correcta.

## Pendiente real

1. Ejecutar `npm run typecheck:mobile` en un checkout integral con todas las dependencias.
2. Iniciar Metro desde un clon limpio sin artefactos previos de `packages/ui-foundation`.
3. Realizar QA visual de Home en 360, 390 y 430 px.
4. Corregir los hallazgos antes de declarar COMPLETADA la línea de fundamentos.

## Próximo paso verificable
Completar las tres validaciones integrales anteriores. Después, continuar con un slice pequeño de Agenda y Detalle que reutilice los fundamentos existentes y agregue sólo los patrones exigidos por esos consumidores.

Infraestructura ya fusionada en `main`:

- `nginx.prod.conf` quedó versionado;
- existen runbooks para despliegue y recuperación segura;
- hay documentación para proteger backups y secretos;
- el smoke público de dominios quedó incorporado a la línea principal.

La línea activa de esta rama sigue siendo la fundación visual/mobile. No reabrir la discusión de infraestructura dentro de PR #5 salvo para reflejar el estado confirmado de `main`.

## Decisiones vigentes

- Una base funcional y una API para todas las verticales.
- Contratos semánticos compartidos; renderizado específico para web y React Native.
- Migración incremental mediante consumidores reales, sin big bang visual.
- Los componentes BF permanecen como adaptadores mientras dure la transición.
- No se renombran identificadores técnicos legacy en esta fase.
- No hay cuentas activas; se prioriza velocidad sin versionar secretos ni depender del estado manual del servidor.
- Toda nueva vertical debe agregarse al registro compartido y cubrirse con pruebas.
- No se crean componentes o iconos sin un caso de uso inmediato.

## Regla de actualización

Todo cambio material debe dejar este archivo respondiendo: qué cambió, qué se verificó, qué falta y cuál es el próximo paso.
