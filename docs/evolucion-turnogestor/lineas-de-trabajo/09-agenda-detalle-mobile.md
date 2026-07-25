# Línea 09 — Agenda y Detalle mobile

Estado: **VALIDACION**

Rama: `agent/mobile-agenda-appointment-patterns`

Base: `main@33238cd`

PR: pendiente de publicación

Última actualización: 2026-07-25

## Objetivo

Continuar la biblioteca visual iniciada en Home con un slice operativo real de Agenda del día y Detalle del turno, manteniendo contratos compartidos y renderizado específico de React Native.

PR #5 no cerró la línea visual mobile: sólo incorporó fundamentos, acciones rápidas y el primer consumidor en Home. Las referencias de interacción de PedidosYa, Mercado Libre, YPF y aplicaciones bancarias continúan vigentes como principios de contexto visible, resumen primero, navegación estable, acciones a un toque y divulgación progresiva; no se copian marcas ni interfaces.

## Disponible antes

- tokens y tres temas semánticos en `packages/ui-foundation`;
- nombres de iconos `calendar` y `receipt`;
- contrato `QuickAction`;
- `BFQuickActionRail` consumido por Home;
- Agenda y Detalle funcionales, pero todavía construidos sobre el stack visual anterior;
- selección de contexto mediante pantalla bloqueante después del login;
- sin navegación inferior persistente entre Agenda y Detalle;
- sin contrato compartido de tarjeta operativa, estado de vista o jerarquía de acciones.

## Contratos incorporados

`packages/ui-foundation` agrega, sin JSX:

- nombres semánticos de iconos para Home, contexto, notificaciones, estados y acciones;
- `BadgeTone`;
- `ViewStateKind`;
- `ActionHierarchy` y `OperationalAction`;
- `ContextSelectorOption`;
- `AppointmentCardVariant`;
- `BottomNavigationDestination`;
- resolución de tema desde el área de especialidad;
- validación de identificadores y de una única acción primaria.

React Native implementa esos contratos mediante:

- `BFThemeProvider`;
- `BFContextHeader` y `BFOperationalHeader`;
- `BFAppointmentCard`;
- `BFActionBar`;
- `BFBottomSheet`;
- `BFViewState`;
- `BFIcon` exhaustivo sobre Ionicons;
- bottom tabs persistentes para Inicio y Agenda.

Web no comparte JSX con React Native y todavía no incorpora equivalentes sin un consumidor real. Debe adoptar los mismos nombres, propiedades, estados, variantes y jerarquía cuando llegue su slice.

## Pantallas consumidoras

### Home

- entra directamente después del login;
- muestra contexto en el encabezado;
- una cuenta Owner con varias sucursales parte en “Todas las sucursales” cuando no existe selección previa;
- una cuenta de una sola sucursal usa ese contexto sin una alternativa redundante;
- campanita con badge y resumen en BottomSheet;
- navegación inferior persistente;
- acciones rápidas filtradas por permiso.

### Agenda

- lista del día agrupada por hora;
- tarjeta compacta de turno;
- nombre real de Sucursal cuando el contexto es consolidado;
- rail para actualizar y abrir el próximo turno;
- estados de carga, vacío y error;
- pocos y muchos turnos sin cambiar de patrón.

### Detalle del turno

- resumen operativo antes que detalle;
- texto largo con wrapping;
- datos secundarios bajo “Ver más detalles”;
- barra fija con la acción principal y acceso a acciones secundarias;
- BottomSheet sólo para acciones reales;
- confirmación explícita antes de cancelar o marcar ausencia;
- estado de éxito posterior a la mutación;
- sin acción nueva de cobro ni cambios en el flujo de ventas.

## Validación ejecutada

- `npm test -w @barberos/ui-foundation`: 6/6;
- `npm run build -w @barberos/api`: correcto;
- `npm run typecheck:mobile`: correcto;
- `git diff --check`: correcto;
- build e instalación del APK debug desde terminal mediante Expo/Gradle: correctos;
- API y Metro consumidos desde `emulator-5554` mediante `adb reverse`;
- 360, 390 y 430 dp: sin overflow horizontal y con bottom navigation visible;
- texto de cliente extraordinariamente largo: correcto en tarjeta y Detalle;
- pocos turnos, 13 turnos y Agenda vacía: correctos;
- error de red y reintento: estado correcto;
- confirmación y éxito de cancelación: correctos sobre datos QA;
- TurnoGestor, TurnoSalón y TurnoConsulta: temas resueltos desde el área;
- Owner con una Sucursal y Owner con varias: entrada directa y contexto correcto;
- rol `STOCK`: Agenda y su acción rápida no se renderizan.

La validación utilizó una base PostgreSQL temporal y datos sintéticos. El emulador se levantó con el ejecutable del Android SDK sin abrir Android Studio.

## Bloqueo físico

`adb devices -l` sólo muestra `emulator-5554`. La aplicación ya fue recorrida en Android emulado; el único bloqueo de QA Android físico es conectar un teléfono, aceptar su clave RSA y repetir el smoke con su serial real.

## Fuera de alcance

- permisos nuevos;
- historias clínicas o registros de atención;
- formularios configurables;
- pagos, Mercado Pago o Rebill;
- alta o reprogramación de turnos;
- cambios destructivos de servicios;
- renombrado general de identificadores legacy.

## Pendiente y próximo slice

1. Publicar, revisar e integrar esta línea como PR separado de presets.
2. Repetir el smoke en un teléfono físico cuando esté conectado.
3. Construir como próximo slice la alta y reprogramación guiada de turnos, reutilizando encabezado, estados, BottomSheet y barra fija sin introducir formularios móviles largos.
