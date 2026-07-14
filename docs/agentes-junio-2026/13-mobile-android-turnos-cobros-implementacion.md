# 13 — Mobile Android: Turnos, Cobros y Operación Diaria

## 1. Objetivo del documento

Documentar la implementación progresiva de la app mobile Android de BarberOS / Barberos.Fashion sobre el backend existente, dejando trazabilidad clara de qué slices se implementaron, qué endpoints reales se reutilizan y qué límites de alcance siguen vigentes.

## 2. Slice 1 — Mobile foundation

Implementado previamente:

- `apps/mobile` como app Expo + React Native + TypeScript dentro del monorepo.
- `packages/api-client` como paquete reusable inicial para auth y contexto tenant.
- `LoginScreen`, `BootScreen`, `ContextSelectionScreen` y `HomeTodayScreen`.
- `AuthProvider` con restauración de sesión, cambio de barbería/sucursal y persistencia de token.
- `expo-secure-store` para almacenar el token de sesión.
- Home Hoy compuesto contra endpoints reales del backend existente.

Endpoints reales consumidos en slice 1:

- `POST /auth/login`
- `GET /auth/me`
- `POST /barberias/seleccionar`
- `POST /sucursales/seleccionar`
- `GET /turnos`
- `GET /notifications/unread-count`
- `GET /caja/diaria`

Validaciones ejecutadas en slice 1:

- `npm install`
- `npm run build -w @barberos/api-client`
- `npm run typecheck -w @barberos/mobile`

## 3. Slice 2 — Agenda y detalle de turnos

Implementado en este ticket:

- `AgendaScreen` para listar turnos del día en formato mobile con cards grandes, agrupación visual por hora y refresh.
- `AppointmentDetailScreen` para ver datos principales del turno y ejecutar acciones simples de estado.
- navegación real:
  - Home Hoy -> Agenda;
  - Home Hoy -> Detalle desde próximos turnos;
  - Agenda -> Detalle;
  - Detalle -> Agenda;
  - Agenda -> Home.
- extensión de `packages/api-client` con `appointmentsClient`:
  - `list`
  - `getById`
  - `updateStatus`
  - `markAsAttended`
- queries con TanStack Query:
  - `['appointments.today', date]`
  - `['appointments.detail', appointmentId]`
- invalidación de:
  - listado de turnos del día;
  - detalle de turno;
  - Home Hoy.

Componentes nuevos del slice 2:

- `BFTurnCard`
- `BFSectionTitle`
- `BFActionRow`
- `BFLoadingState`
- `BFErrorState`

Endpoints reales reutilizados en slice 2:

- `GET /turnos`
- `GET /turnos/:id`
- `PATCH /turnos/:id/estado`
- `POST /turnos/:id/marcar-atendido`

Decisiones de UX:

- Agenda queda acotada al día actual para mantener el segundo slice pequeño y operativo.
- La agrupación por hora reemplaza una grilla administrativa; prioriza lectura rápida y toque directo.
- El detalle muestra cliente, servicio, profesional, fecha/hora, observaciones, precios y estados sin mezclar todavía ventas ni cobros.
- Las acciones visibles son prudentes y simples:
  - cambios de estado frecuentes;
  - marcar atendido;
  - refrescar.

Permisos y alcance:

- no se duplica filtrado sensible de `BARBERO`; el backend sigue acotando agenda propia cuando corresponde;
- no se agregan acciones de caja ni cobro en este slice;
- frontend sólo oculta acciones que no tienen sentido operativo simple en estados terminales.

Limitaciones vigentes:

- sin cobro de turno;
- sin venta desde turno;
- sin venta rápida;
- sin alta/edición avanzada de turno;
- sin flujo completo de clientes;
- sin solicitudes públicas completas;
- sin push nativo.

## 4. Decisiones técnicas vigentes

- Android primero.
- iOS preparado a nivel de arquitectura base, sin resolver particularidades hoy.
- No PWA.
- Backend existente como fuente de verdad.
- No duplicar lógica de negocio en mobile.
- No tocar pagos SaaS.
- No tocar Mercado Pago SaaS.
- No tocar Rebill.
- No tocar provider selection.

## 5. Próximo slice recomendado

Implementar Cobrar turno con venta desde turno y medios manuales, reutilizando el circuito oficial `turno -> venta borrador -> cobro`, sin crear endpoints nuevos ni introducir lógica paralela de caja.

## 6. Slice 3 — Cobrar turno desde mobile

Implementado en este ticket:

- acción `Cobrar turno` desde `AppointmentDetailScreen`.
- pantalla `AppointmentChargeScreen` para:
  - crear o recuperar la venta borrador desde turno;
  - mostrar resumen operativo de venta;
  - seleccionar medio de pago manual;
  - editar importe;
  - cargar referencia / nota opcional;
  - confirmar el cobro.
- extensión de `packages/api-client` con `salesClient`:
  - `createOrGetFromAppointment`
  - `getById`
  - `confirm`
  - `collect`

Endpoints reales reutilizados en slice 3:

- `POST /ventas/desde-turno/:turnoId`
- `GET /ventas/:id`
- `POST /ventas/:id/cobros`

Contrato relevado y decisión aplicada:

- `POST /ventas/desde-turno/:turnoId` no requiere body;
- devuelve una `Venta` completa con items, cliente, barbero, cobros y turno relacionado;
- `POST /ventas/:id/cobros` acepta:
  - `fecha`
  - `medioPago`
  - `monto`
  - `observacion`
- el endpoint de cobro confirma automáticamente una venta en `BORRADOR`, por eso el slice no llama a `/ventas/:id/confirmar` en el flujo principal;
- el endpoint devuelve la venta rehidratada y actualiza `estadoCobro` del turno asociado.

Invalidaciones ejecutadas al cobrar:

- `appointments.detail`
- `appointments.today`
- `home-today`
- `sales.turnoDraft`
- `sales.detail`

Limitaciones vigentes:

- no se creó flujo de anulación;
- no se creó edición de venta borrador;
- no se agregó query dedicada de caja diaria fuera de la composición de Home Hoy;

## 7. Slice 3B — Corrección de medios de pago reales

Motivo de la corrección:

- el slice 3 había quedado funcional, pero con mapeos temporales que mezclaban medios reales con enums genéricos;
- como todavía no hay cuentas reales operando este circuito nuevo, se corrigió ahora el contrato para evitar deuda semántica.

Enum final de `MedioPago`:

- `EFECTIVO`
- `TRANSFERENCIA`
- `MERCADO_PAGO`
- `QR_MERCADO_PAGO`
- `CUENTA_DNI`
- `TARJETA_DEBITO`
- `TARJETA_CREDITO`
- `POS_EXTERNO`
- `CUENTA_CORRIENTE`
- `OTRO`

Qué pasó con `POSTNET`:

- se eliminó del enum vigente de Prisma y shared;
- la migración formal renombra `POSTNET` a `POS_EXTERNO`, preservando datos existentes si aparecieran registros legacy;
- mobile ya no muestra ni usa `POSTNET`.

Migración creada:

- `apps/api/prisma/migrations/20260709173000_expand_medio_pago_manuals/migration.sql`

Cambios aplicados:

- backend:
  - Prisma schema actualizado;
  - `createCashMovement()` sigue excluyendo sólo `CUENTA_CORRIENTE`, ahora usando helper compartido;
  - `POST /ventas/:id/cobros` acepta los nuevos medios por ampliación del schema shared.
- shared:
  - `medioPagoSchema` ampliado;
  - helpers agregados para label, orden UI e impacto en caja.
- web:
  - selector de cobros actualizado con el enum real;
  - labels de ventas y caja actualizados para mostrar nombres visibles correctos.
- mobile:
  - la pantalla de cobro usa valores reales para `QR_MERCADO_PAGO`, `CUENTA_DNI` y `POS_EXTERNO`;
  - se agregaron además débito, crédito y cuenta corriente al selector visual;
  - no queda ninguna función de mapeo temporal.

Confirmación:

- no queda mapeo temporal de QR Mercado Pago, Cuenta DNI o POS externo hacia medios genéricos.

## 8. Slice 3C — Tests focales de medios de pago y caja

Qué casos se cubrieron:

- `QR_MERCADO_PAGO`;
- `CUENTA_DNI`;
- `POS_EXTERNO`;
- `CUENTA_CORRIENTE`;
- cobro parcial con `QR_MERCADO_PAGO`.

Medios validados:

- `QR_MERCADO_PAGO` se conserva como medio real y genera caja diaria con ese valor exacto;
- `CUENTA_DNI` se conserva como medio real y no se sustituye por `TRANSFERENCIA` ni `OTRO`;
- `POS_EXTERNO` se conserva como medio real y no deja rastros de `POSTNET`;
- `CUENTA_CORRIENTE` conserva el registro comercial y evita movimiento inmediato de caja.

Qué se verificó sobre caja:

- creación de `MovimientoCaja` para `QR_MERCADO_PAGO`, `CUENTA_DNI` y `POS_EXTERNO`;
- agrupación diaria `porMedioPago` con el valor exacto esperado;
- ausencia de sustitutos genéricos o legacy;
- ausencia de movimiento inmediato cuando el medio es `CUENTA_CORRIENTE`;
- en cobro parcial, caja registra sólo el monto cobrado.

Qué se verificó sobre turno:

- el flujo crea o recupera la venta desde turno;
- el turno queda `COBRADO` cuando el saldo queda cubierto;
- el turno queda `PENDIENTE` cuando el cobro es parcial.

Qué se verificó sobre venta:

- creación y reutilización del borrador desde turno;
- creación de `CobroCliente` con el medio exacto;
- estado `COBRADA` cuando el monto cubre el total;
- estado `COBRADA_PARCIAL` y saldo pendiente correcto en el caso parcial.

Qué quedó pendiente:

- no se agregaron tests de UI mobile o web porque el ticket pedía blindaje focal del backend y los helpers shared;
- no se amplió a venta rápida sin turno.

Comandos ejecutados:

- `npx tsx --test packages/shared/src/medio-pago.test.ts`
- `npm run test:file -- src/modules/ventas.payment-methods.test.ts`
- `npm run build -w @barberos/shared`
- `npm run prisma:generate`
- `npx prisma validate`
- `npm run build -w @barberos/api`
- `npm run build -w @barberos/api-client`
- `npm run typecheck -w @barberos/mobile`
- `npm run build -w @barberos/web`

## 9. Slice 3D — Tests focales de anulación de ventas

Qué casos se cubrieron:

- anulación de venta `BORRADOR` creada desde turno, sin cobros;
- anulación de venta `CONFIRMADA` sin cobros;
- rechazo de anulación para venta `COBRADA`;
- rechazo de anulación para venta `COBRADA_PARCIAL`;
- venta con item de producto sin cobros ni `stockDescontado`, para verificar que no haya reversa de stock espuria;
- venta cobrada con `CUENTA_CORRIENTE`, para verificar que tampoco se pueda anular y que la cuenta corriente quede consistente.

Qué se verificó sobre la ruta `POST /ventas/:id/anular`:

- permite anular cuando todavía no existen `CobroCliente` asociados;
- deja la venta en `ANULADA` y el saldo pendiente en `0`;
- si la venta viene de turno, deja `turno.estadoCobro` en `PENDIENTE` cuando corresponde;
- si la venta confirmada había generado `VENTA_A_CREDITO`, registra luego el movimiento `ANULACION`;
- rechaza anular cualquier venta que ya tenga cobros registrados, incluso si el medio es `CUENTA_CORRIENTE`;
- no genera movimientos de caja adicionales al anular.

Qué se verificó sobre stock y cuenta corriente:

- una venta con producto y `stockDescontado=false` no toca `stockActual` al anularse;
- no se generan `MovimientoInventario` espurios en esa anulación;
- en `CUENTA_CORRIENTE`, la venta cobrada conserva los movimientos `VENTA_A_CREDITO` y `COBRO` y no genera `ANULACION` porque la ruta rechaza la anulación por tener cobros.

Tests agregados:

- `apps/api/src/modules/ventas.cancellation.test.ts`

Comandos ejecutados:

- `npm run test:file -- src/modules/ventas.cancellation.test.ts`
- `npm run build -w @barberos/shared`
- `npm run prisma:generate`
- `npx prisma validate`
- `npm run build -w @barberos/api`
- `npm run build -w @barberos/api-client`
- `npm run typecheck -w @barberos/mobile`
- `npm run build -w @barberos/web`

## 10. Slice 4 — Venta rápida sin turno

Objetivo:

- permitir una venta simple de mostrador desde mobile, sin turno previo, reutilizando `POST /ventas` y `POST /ventas/:id/cobros` sin crear circuito paralelo de caja.

Pantallas agregadas:

- `QuickSaleScreen`;
- acción rápida `Nueva venta` conectada desde `HomeTodayScreen`.

Componentes reutilizados o extraídos:

- reutilizados: `BFScreen`, `BFHeader`, `BFCard`, `BFButton`, `BFChip`, `BFLoadingState`, `BFErrorState`, `BFSectionTitle`, `BFStatusBadge`;
- extraídos para no duplicar UI entre cobro de turno y venta rápida: `BFPaymentMethodCard`, `BFMoneyInput`, `BFSuccessState`, `BFInlineNotice`.

Clientes API agregados:

- `createCustomersClient` con `search`;
- `createBarbersClient` con `list`;
- `createServicesClient` con `list`;
- `salesClient.create` para reutilizar `POST /ventas`.

Endpoints consumidos:

- `GET /clientes`;
- `GET /barberos`;
- `GET /servicios`;
- `POST /ventas`;
- `GET /ventas/:id`;
- `POST /ventas/:id/cobros`.

Flujo implementado:

- Home Hoy muestra la acción rápida `Nueva venta`;
- la pantalla `QuickSaleScreen` pide cliente existente, profesional y un servicio;
- el total se previsualiza con el precio del servicio, pero el documento real lo sigue armando el backend;
- el cobro usa el mismo set de medios reales del slice 3B;
- si el cobro falla después de crear la venta, el screen conserva `saleId` para reintentar el cobro sobre la misma venta y no duplicar borradores innecesarios;
- al cobrar, se invalida `home-today` y `sales.detail`.

Medios de pago soportados:

- `EFECTIVO`;
- `TRANSFERENCIA`;
- `MERCADO_PAGO`;
- `QR_MERCADO_PAGO`;
- `CUENTA_DNI`;
- `TARJETA_DEBITO`;
- `TARJETA_CREDITO`;
- `POS_EXTERNO`;
- `CUENTA_CORRIENTE`;
- `OTRO`.

Permisos:

- frontend habilita la acción para `OWNER`, `ADMIN`, `CAJERO` y `BARBERO`;
- el backend sigue siendo la fuente de verdad para aceptar o rechazar la operación según scope;
- para `BARBERO` se muestra un aviso prudente de alcance sin relajar validaciones.

Qué quedó fuera de alcance:

- alta rápida o edición de cliente;
- múltiples servicios complejos;
- productos;
- descuentos o ajustes;
- anulación desde mobile;
- edición de venta;
- guardado explícito de borradores para después;
- integraciones automáticas de QR, Point o Cuenta DNI.

Backend:

- no fue necesario tocar backend;
- no se agregaron endpoints ni tests API nuevos en este slice.

Validaciones ejecutadas:

- `npm run build -w @barberos/api-client`
- `npm run typecheck -w @barberos/mobile`
- `npm run build -w @barberos/shared`
- `npm run build -w @barberos/api`
- `npm run build -w @barberos/web`

## 11. Slice 4B — Venta rápida con consumidor final y alta rápida de cliente

Objetivo:

- sacar a `QuickSaleScreen` de la dependencia rígida con cliente existente;
- permitir venta con cliente existente, consumidor final y alta rápida de cliente en el mismo flujo de mostrador.
- esta decisión quedó luego revertida por criterio de producto final.

Problema operativo que resuelve:

- en mostrador puede aparecer una persona sin turno y sin ficha previa;
- el slice 4 obligaba siempre a seleccionar un cliente existente para poder cobrar;
- eso volvía frágil el flujo cuando sólo hacía falta vender rápido o crear una ficha mínima en el momento.

Pantallas modificadas:

- `QuickSaleScreen`;
- sin cambios de navegación adicionales fuera del screen ya agregado en Slice 4.

Clientes API agregados:

- `customersClient.create` para reutilizar `POST /clientes`;
- `createQuickCustomer()` en la capa mobile de lookups.

Flujo con cliente existente:

- el usuario elige `Buscar cliente`;
- busca por nombre, teléfono o email;
- selecciona un cliente existente;
- sigue con profesional, servicio, medio de pago y cobro como en Slice 4.

Flujo consumidor final:

- el usuario elige `Consumidor final`;
- la venta se crea sin `clienteId` asociado;
- no se crea cliente ficticio ni se inventan datos;
- el screen bloquea de antemano `CUENTA_CORRIENTE` y los cobros parciales en este modo, alineado con la validación real del backend.

Flujo alta rápida:

- el usuario elige `Crear cliente`;
- aparece un formulario compacto dentro de la misma card;
- al guardar, el cliente creado queda seleccionado automáticamente;
- luego la venta sigue por el mismo flujo de profesional, servicio y cobro.

Límite real del contrato actual:

- el pedido original planteaba apellido y teléfono opcionales;
- no fue posible llevar eso al frontend sin tocar Prisma y contrato backend, porque hoy `clienteSchema` y el modelo `Cliente` requieren `apellido` y `telefono`;
- para respetar la restricción de no tocar Prisma ni inventar datos, la alta rápida usa el contrato vigente y muestra ese límite de forma explícita en UI.

Permisos:

- `Buscar cliente` queda disponible para roles que ya pueden consultar `GET /clientes` según backend;
- `Consumidor final` queda disponible mientras la venta sin cliente sea válida, y el backend actual lo permite;
- `Crear cliente` se limita en frontend a `OWNER` y `ADMIN`, sin agregar permisos nuevos;
- `CAJERO` y `BARBERO` siguen pudiendo vender sin cliente o con cliente existente si el backend lo permite en su scope.

Limitaciones:

- sigue sin múltiples servicios;
- sigue sin productos;
- sigue sin descuentos o ajustes;
- sigue sin edición avanzada de cliente;
- sigue sin anulación mobile;
- la alta rápida no llegó al ideal de apellido/teléfono opcionales por el contrato backend actual.

Backend:

- no se tocó backend;
- no se tocaron Prisma ni migraciones;
- no se agregaron tests API en este slice.

Validaciones ejecutadas:

- `npm run build -w @barberos/api-client`
- `npm run typecheck -w @barberos/mobile`
- `npm run build -w @barberos/shared`
- `npm run build -w @barberos/api`
- `npm run build -w @barberos/web`

## 12. Decisión final — Cliente obligatorio en venta rápida

Objetivo:

- corregir Slice 4B para que la venta rápida mobile no permita más ventas sin cliente;
- exigir ficha real y completa al crear cliente desde mostrador.

Cambios implementados:

- `QuickSaleScreen` elimina el modo `Consumidor final` y obliga a seleccionar o crear cliente antes de cobrar;
- la creación rápida valida `nombre`, `apellido`, `telefono` y `email` válido también desde UI mobile;
- `clienteSchema` pasa a requerir `email` válido y `POST /clientes`/`PUT /clientes/:id` dejan de persistir `null` en nuevas operaciones;
- `ClientesPage` en web explicita el email obligatorio en altas/ediciones y marca los faltantes existentes como legado.

Compatibilidad elegida:

- no se tocó Prisma en este ajuste porque el objetivo era corregir criterio de producto sin migración destructiva sobre históricos;
- los clientes viejos sin email pueden seguir existiendo, pero no se permiten nuevas altas operativas sin email.

Tests y validaciones:

- test nuevo `apps/api/src/modules/clientes.contract.test.ts` para creación con email, rechazo de email faltante/inválido y búsqueda por email;
- `npm run test:file -w @barberos/api -- src/modules/clientes.contract.test.ts`
- `npm run typecheck -w @barberos/mobile`
- `npm run build -w @barberos/api`
- `npm run build -w @barberos/web`

## 13. Slice 4C — Cliente obligatorio en ventas manuales

Motivo:

- cerrar la regla de producto también en backend para que nuevas ventas manuales no puedan nacer sin cliente real;
- evitar que web u otros clientes dependan solamente de la restricción mobile.

Cambio en `POST /ventas`:

- el endpoint dejó de parsear con el esquema genérico flexible y pasó a usar `ventaManualSchema`;
- `clienteId` ahora es obligatorio y debe ser un `cuid` válido en el contrato de alta manual;
- si falta `clienteId`, si viene `null` o si no es válido, la API responde rechazo de validación consistente con el patrón actual;
- si `clienteId` no existe dentro de la barbería, el endpoint responde `400` con `Cliente inválido`.

Diferencia con `POST /ventas/desde-turno/:turnoId`:

- ese flujo no se tocó;
- sigue creando o recuperando el borrador a partir del cliente ya resuelto en el turno;
- por eso mantiene compatibilidad operativa con cobrar turno sin exigir un payload manual paralelo.

Tests agregados:

- `apps/api/src/modules/ventas.manual-client.test.ts`;
- cubre alta manual con cliente real;
- cubre rechazo sin `clienteId`;
- cubre rechazo con `clienteId = null`;
- cubre rechazo con `clienteId` inexistente;
- cubre que `POST /ventas/desde-turno/:turnoId` siga tomando cliente desde el turno.

Impacto en mobile:

- `QuickSaleScreen` ya venía enviando cliente real obligatorio;
- `packages/api-client` ahora tipa `salesClient.create` con `VentaManualInput`, reforzando la regla también a nivel TypeScript.

Impacto en web:

- el facturador deja de serializar `clienteId || null` al crear venta manual;
- la validación de encabezado muestra el mensaje `Seleccioná un cliente para registrar la venta.` antes de llegar al backend.

Decisión sobre Prisma:

- no se modificó Prisma;
- `Venta.clienteId` sigue nullable por compatibilidad con datos legacy e históricos;
- la obligación queda cerrada en contrato API de nuevas ventas manuales.

Validaciones ejecutadas:

- `npm run test:file -w @barberos/api -- src/modules/ventas.manual-client.test.ts`
- `npm run build -w @barberos/shared`
- `npm run build -w @barberos/api`
- `npm run build -w @barberos/api-client`
- `npm run typecheck -w @barberos/mobile`
- `npm run build -w @barberos/web`

## 14. Slice 4D — Cliente obligatorio en edición y confirmación de ventas

Motivo:

- todavía podían existir borradores manuales legacy sin cliente porque `Venta.clienteId` sigue nullable en Prisma;
- hacía falta impedir que esas ventas avanzaran por edición, confirmación o cobro sin antes corregir el cliente.

Regla para borradores legacy:

- una venta manual legacy sin cliente puede seguir existiendo en base;
- no puede guardarse nuevamente, confirmarse ni cobrarse hasta seleccionar un cliente real;
- el camino válido de saneamiento es editarla agregando `clienteId`.

Cambios en PATCH:

- `PATCH /ventas/:id` calcula el estado resultante de `clienteId` + `turnoId`;
- si la venta sigue siendo manual y queda sin cliente, rechaza con `Seleccioná un cliente para continuar con la venta.`;
- si se agrega cliente válido, la corrección pasa y el borrador queda listo para seguir su flujo normal.

Cambios en confirmar:

- `POST /ventas/:id/confirmar` ahora rechaza ventas manuales sin cliente con `Seleccioná un cliente para confirmar la venta.`.

Cambios en cobros:

- `POST /ventas/:id/cobros` ahora rechaza ventas manuales sin cliente con `Seleccioná un cliente para cobrar la venta.`;
- esto protege tanto borradores legacy como cualquier intento web/manual que llegue a esa instancia.

Impacto en web:

- el facturador ya validaba cliente antes de guardar o confirmar;
- además, `InvoiceHeaderStep` ahora muestra un aviso visible cuando se abre una venta manual sin cliente: `Seleccioná un cliente para continuar con la venta.`.

Impacto en mobile:

- no hizo falta tocar `QuickSaleScreen`;
- `AppointmentChargeScreen` sigue funcionando porque entra por `POST /ventas/desde-turno/:turnoId` y ese flujo mantiene cliente desde el turno.

Tests agregados:

- se amplió `apps/api/src/modules/ventas.manual-client.test.ts`;
- rechazo de `PATCH` sobre borrador manual legacy sin cliente;
- corrección válida del legacy agregando cliente;
- rechazo de confirmación sin cliente;
- rechazo de cobro sin cliente;
- continuidad de cobro en venta con cliente;
- continuidad del flujo desde turno.

Decisión de no tocar Prisma:

- no se modificó Prisma;
- no se crearon migraciones;
- `Venta.clienteId` sigue nullable sólo para compatibilidad histórica.

Validaciones ejecutadas:

- `npm run test:file -w @barberos/api -- src/modules/ventas.manual-client.test.ts`
- `npm run build -w @barberos/shared`
- `npm run build -w @barberos/api`
- `npm run build -w @barberos/api-client`
- `npm run typecheck -w @barberos/mobile`
- `npm run build -w @barberos/web`

## Slice QA — Build Android y revisión visual inicial

Objetivo:

- verificar que la app mobile actual compile localmente;
- confirmar el comando real de arranque Android;
- dejar documentado el estado exacto del entorno para revisión visual manual antes de nuevos slices.

Comandos ejecutados:

- `npm run build -w @barberos/shared`
- `npm run build -w @barberos/api-client`
- `npm run typecheck -w @barberos/mobile`
- `npm run android:mobile`

Resultado:

- `@barberos/shared` compiló correctamente;
- `@barberos/api-client` compiló correctamente;
- `@barberos/mobile` pasó typecheck correctamente;
- `npm run android:mobile` levantó Expo/Metro, pero no pudo abrir Android porque no había dispositivo conectado ni emulador disponible.

Corrección posterior de workflow local:

- al probar con emulador real y dev build ya instalada apareció un problema nuevo de entorno local;
- coexistían dos sesiones de Metro distintas, una genérica y otra de dev client, con puertos `8081` y `8082`;
- eso dejaba a Expo Dev Launcher alternando entre pantalla de runtime, pantalla vacía y errores de stream al cargar el bundle.

Ajuste aplicado en scripts:

- `apps/mobile/package.json`:
  - `start` ahora usa `expo start --dev-client --host localhost --port 8081 --clear`;
  - `android` ahora hace `adb reverse tcp:8081 tcp:8081 && adb reverse tcp:4000 tcp:4000 && expo start --dev-client --host localhost --port 8081 --android --clear`;
  - `android:build` quedó separado como `expo run:android` para rebuild nativo explícito;
- `package.json` raíz:
  - `android:mobile` conserva el rol de abrir la app ya instalada con Metro único;
  - `android:mobile:build` quedó disponible para recompilar la app nativa cuando haga falta.

Estado después del ajuste:

- el flujo quedó mejor alineado con Expo Development Build y Android Emulator;
- `android:mobile` ya no depende del puerto alternativo que Expo proponía cuando encontraba otro Metro abierto;
- el emulador ya tiene `adb reverse` para `8081` y `4000`, dejando consistente tanto bundle como API local.

Bloqueo todavía observado:

- Expo Dev Launcher sigue mostrando inestabilidad de carga del proyecto según la sesión previa del runtime;
- en una de las corridas apareció explícitamente `There was a problem loading the project` con `java.io.IOException: unexpected end of stream on http://127.0.0.1:8082/...`;
- ese error quedó asociado al Metro genérico/conflictivo y motivó el cambio de scripts a una única sesión fija.

Cómo correr la app:

- comando principal: `npm run android:mobile`
- comando alternativo para sólo levantar Metro del dev client: `npm run dev:mobile`
- rebuild nativo explícito: `npm run android:mobile:build`
- el backend/API debe estar disponible antes de probar login, agenda, cobro y venta rápida.

API URL usada:

- por defecto la app resuelve `http://10.0.2.2:4000/api` desde `apps/mobile/src/api/resolveApiBaseUrl.ts`;
- ese valor sirve para Android Emulator apuntando al host local;
- para dispositivo físico, definir `EXPO_PUBLIC_API_URL=http://<IP_LAN_DEL_HOST>:4000/api` antes de arrancar Expo.

Ejemplos útiles:

- emulador Android: `npm run android:mobile`
- rebuild Android si cambió capa nativa o el dev launcher quedó desalineado: `npm run android:mobile:build`
- dispositivo físico en la misma red: `EXPO_PUBLIC_API_URL=http://192.168.x.x:4000/api npm run android:mobile`

Entorno requerido para Android:

- Android Studio instalado con al menos un AVD listo, o dispositivo físico conectado por USB;
- SDK/adb disponibles en el entorno local;
- en dispositivo físico, USB debugging habilitado.

Problemas encontrados:

- no hubo errores de TypeScript ni de dependencias mobile en este slice;
- Expo pudo iniciar Metro;
- el único bloqueo real fue de entorno Android local:
  - `No Android connected device found, and no emulators could be started automatically.`

Ajustes hechos:

- no hizo falta tocar código mobile;
- no se agregaron features;
- no se tocó backend de negocio, Prisma ni contratos fuera de esta validación de arranque.

Checklist visual pendiente:

- Login
- Contexto barbería/sucursal
- Home Hoy
- Agenda
- Detalle de turno
- Cobrar turno
- Venta rápida
- Crear cliente
- Buscar cliente
- Selector de medio de pago
- Estado de éxito
- Errores
- pantalla chica 360px
- pantalla chica 390px
- pantalla chica 430px

Próximos ajustes recomendados:

- correr la app con AVD o celular real y registrar capturas/observaciones por pantalla;
- verificar conectividad de `EXPO_PUBLIC_API_URL` en dispositivo físico;
- si la revisión visual detecta overflow, scroll o jerarquía débil en 360/390/430 px, abrir un slice UI puntual sin mezclar lógica de negocio.