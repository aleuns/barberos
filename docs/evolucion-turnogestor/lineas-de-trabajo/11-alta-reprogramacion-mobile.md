# Línea 11 — Alta y reprogramación guiada mobile

Estado: **COMPLETADA**

Rama: `agent/mobile-appointment-guided-flow`

Base: `main@bdb87b2`

PR: [#23](https://github.com/aleuns/barberos/pull/23)

Integración: squash merge `3200ff7`

Última actualización: 2026-07-25

## Objetivo

Agregar un flujo mobile pequeño y completo para crear y reprogramar turnos, reutilizando los contratos de la Línea 09 y evitando un formulario largo.

## Alcance

- acción “Nuevo turno” desde Agenda;
- reprogramación desde Detalle;
- selección guiada y resumida;
- cliente existente para el alta;
- servicio y profesional compatibles;
- fechas próximas y horarios derivados de la agenda real del profesional;
- ocupaciones del día descontadas antes de confirmar;
- validación final del backend ante carreras o cambios;
- Sucursal concreta sólo cuando la mutación la exige;
- resumen, confirmación, carga, error y éxito;
- barra fija para avanzar o guardar.

## Contratos

La UI foundation incorpora contratos sin JSX para:

- `GuidedFlowStep` y `GuidedFlowStepStatus`;
- `SelectionOptionState`;
- `defineGuidedFlowSteps()`, que valida identificadores únicos y exactamente un paso actual.

React Native implementa `BFStepProgress` y `BFSelectionCard`, consumidos por `AppointmentFlowScreen`. Web no incorpora JSX sin un consumidor real.

## Disponible antes de esta línea

- Agenda del día y tarjeta compacta;
- Detalle con resumen y progressive disclosure;
- encabezado y selector de Sucursal;
- notificaciones, bottom navigation, BottomSheet y barra fija;
- contratos compartidos de estados, badges, tarjeta y jerarquía de acciones;
- POST/PATCH de turnos en la API, con validación tenant-aware y de solapamientos.

No existían en mobile un alta guiada, una reprogramación guiada ni un cálculo local de horarios que descontara ocupaciones reales.

## Implementación

- `AgendaScreen` abre “Nuevo turno” desde el rail operativo;
- `AppointmentDetailScreen` ofrece “Reprogramar turno” dentro de acciones secundarias;
- `AppointmentFlowScreen` guía alta en cinco pasos y reprogramación en dos;
- `appointmentsApi` y `packages/api-client` exponen creación, actualización y consulta por fecha;
- `appointmentSlots.ts` cruza disponibilidad del profesional, duración, ocupaciones activas y fecha;
- cancelados y ausentes liberan bloques;
- la reprogramación excluye el turno actual del cálculo;
- fechas de alta se limitan a los próximos siete días;
- servicios cuya duración no sea múltiplo de 15 reservan el siguiente bloque completo. Un servicio de 40 minutos ocupa 45 y la UI lo explica;
- el backend vuelve a validar disponibilidad y solapamientos dentro del POST/PATCH.

## Decisiones de alcance

- reprogramar conserva cliente, servicio y profesional en este primer slice;
- el alta busca y selecciona un cliente existente;
- crear clientes permanece fuera para evitar convertir el flujo en un formulario largo;
- el frontend sugiere horarios con datos reales, pero POST/PATCH siguen siendo la autoridad final;
- no se habilita `forceOverlap`.

## Fuera de alcance

- permisos nuevos;
- historias clínicas o formularios configurables;
- pagos, Mercado Pago o Rebill;
- onboarding de presets;
- creación o edición de clientes;
- sobreturnos;
- renombrado de contratos legacy.

## Validación ejecutada

- UI foundation: 7/7;
- slots mobile: 4/4, incluidos ocupación, cancelación, turno ignorado, pasado y redondeo a bloque;
- solapamientos API: 9/9;
- builds de shared, API client y API: correctos;
- `npm run typecheck:mobile`: correcto;
- `assembleDebug`: correcto, 543 tareas;
- APK debug instalado sin Android Studio;
- Android emulado `emulator-5554`: alta real y reprogramación real contra API y PostgreSQL temporales;
- alta: `09:00–09:45`, estado pendiente, sin cobro ni caja;
- reprogramación: `10:00–10:45` a `11:00–11:45`;
- vista consolidada bloquea mutaciones hasta seleccionar una Sucursal concreta;
- 360, 390 y 430 dp sin recorte horizontal;
- TurnoGestor, TurnoSalón y TurnoConsulta mediante resolución de área y recarga de sesión;
- Owner multi-sucursal, Owner de una Sucursal y rol `STOCK` verificados;
- error real de bloque inválido detectado en QA, corregido y cubierto por prueba;
- sin errores `ReactNativeJS`, fatal exception ni ANR durante el recorrido final.

## Pendiente real

- repetir el recorrido en teléfono Android físico cuando `adb devices -l` muestre un serial no emulado;
- mantener creación de cliente y edición de servicio/profesional para slices posteriores.

## Próximo slice

Clientes mobile: búsqueda/lista, detalle en lectura y edición por secciones, reutilizando selección, estados y progressive disclosure sin convertir el flujo de turnos en un formulario largo.
