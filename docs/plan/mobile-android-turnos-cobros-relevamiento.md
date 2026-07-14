# Mobile Android — Relevamiento Turnos, Cobros y Caja

## 1. Objetivo

Relevar el circuito técnico y funcional ya existente en la web app y el backend de BarberOS / Barberos.Fashion para planificar una app mobile Android nativa con React Native + Expo, sin reconstruir la operación desde cero y sin tocar pagos SaaS.

El objetivo de este documento es identificar:

- qué backend y contratos actuales se pueden reutilizar desde mobile;
- qué flujos web ya resuelven agenda, ventas, cobros, caja, clientes, profesionales y solicitudes públicas;
- qué gaps mínimos existen para una V1 operativa desde celular;
- qué límites de alcance conviene respetar para no mezclar operación diaria del salón con pagos SaaS ni con rediseños estructurales.

Nota de convención documental: se usa `docs/plan/` porque es la ubicación pedida, la carpeta no existía y no aparece una convención alternativa más fuerte en el repo que la reemplace.

## 2. Decisiones de alcance

- Plataforma objetivo inicial: Android.
- La arquitectura debe dejar el camino abierto para iPhone, pero sin resolver hoy particularidades de iOS.
- La app objetivo es nativa mobile con React Native + Expo + TypeScript.
- El backend actual es la fuente principal; no se propone reescribir lógica core en mobile.
- El slice V1 se concentra en operación diaria del salón:
  - agenda / turnos;
  - detalle de turno;
  - alta o edición de turno dentro del circuito actual;
  - cobro de turno;
  - venta rápida;
  - registro manual de medios de pago;
  - impacto en caja a través del circuito actual;
  - consulta básica de clientes;
  - notificaciones operativas;
  - solicitudes públicas relevantes.
- Se privilegia reutilizar endpoints y contratos existentes antes que crear APIs específicas.

## 3. No objetivos

- No PWA.
- No marketplace.
- No app cliente final.
- No directorio público.
- No campañas / prospectos.
- No rediseño multi-sucursal real.
- No rediseño de roles y permisos.
- No cambios en cobro SaaS.
- No cambios en Mercado Pago SaaS.
- No cambios en Rebill.
- No cambios en provider selection.
- No cambios en suscripciones SaaS.
- No implementación de Mercado Pago QR integrado.
- No implementación de Mercado Pago Point.
- No integración automática de Cuenta DNI.
- No migraciones ni modelos nuevos en este relevamiento.

## 4. Estado actual relevado

### 4.1 Turnos

Modelado actual:

- `Turno` ya cubre el núcleo operativo necesario para mobile V1.
- Campos clave actuales:
  - `barberiaId`, `sucursalId`, `clienteId`, `barberoId`, `servicioId`;
  - `fecha`, `horaInicio`, `horaFin`;
  - `estado`, `estadoAtencion`, `estadoCobro`;
  - `precioEstimado`, `precioFinal`;
  - `source`, `observaciones`, `movimientoCajaId`;
  - relación opcional 1:1 con `Venta`.
- Relaciones directas:
  - cliente;
  - barbero;
  - servicio;
  - sucursal;
  - venta;
  - solicitud pública aprobada (`approvedPublicBookingRequest`).

Estados actuales:

- `TurnoEstado`: `PENDIENTE`, `CONFIRMADO`, `EN_ATENCION`, `ATENDIDO`, `CANCELADO`, `NO_ASISTIO`, `BLOQUEADO`.
- `AtencionEstado`: `PENDIENTE`, `EN_ATENCION`, `ATENDIDO`, `CANCELADO`, `NO_ASISTIO`.
- `CobroEstado`: `PENDIENTE`, `COBRADO`, `NO_APLICA`.

Endpoints existentes:

- `GET /turnos`: lista por fecha o rango, con filtro opcional por barbero y sucursal.
- `POST /turnos`: crea turno.
- `GET /turnos/:id`: detalle de turno.
- `PUT /turnos/:id` y `PATCH /turnos/:id`: edición / reprogramación.
- `PATCH /turnos/:id/estado`: cambio puntual de estado.
- `POST /turnos/:id/marcar-atendido`: marca atención finalizada.
- `DELETE /turnos/:id`: elimina turno.
- `POST /turnos/:id/generar-movimiento`: genera movimiento de caja legacy.

Validaciones y reglas:

- Requiere `appointments` y `requireTenant`.
- Si el rol es `BARBERO`, el backend limita la agenda al `barberoId` resuelto para el usuario autenticado.
- La creación y edición validan referencias de cliente, barbero y servicio dentro de la barbería activa.
- Se valida rango horario.
- Se valida compatibilidad con configuración del profesional.
- El solapamiento se resuelve por política de overlap con `BLOCK`, `WARN` o `ALLOW` usando `enforceOverlapPolicy`.
- El backend ya soporta `forceOverlap` para casos advertidos.

Vínculo con ventas y caja:

- El flujo actual correcto no es “caja directa desde turno” como patrón principal.
- `POST /turnos/:id/marcar-atendido` deja el turno listo para facturación.
- `POST /ventas/desde-turno/:turnoId` crea o recupera un borrador de venta asociado al turno.
- El cobro de la venta actualiza `estadoCobro` del turno.
- `POST /turnos/:id/generar-movimiento` existe, pero hoy queda como circuito legacy y no conviene usarlo como base de la app mobile V1.

Qué puede consumir mobile directamente:

- listado diario o por rango;
- detalle;
- alta;
- edición;
- cambio de estado;
- marcar atendido.

Qué conviene adaptar o revisar antes de mobile fuerte:

- un endpoint agregado “home hoy” no existe; mobile tendría que componer con `/turnos`, `/notifications/unread-count`, `/caja/diaria` y eventualmente `/public-booking-requests`.
- el flujo legacy `generar-movimiento` no debe guiar el diseño V1.

### 4.2 Ventas

Modelado actual:

- `Venta` ya representa un documento operativo real.
- Campos clave:
  - `barberiaId`, `sucursalId`, `clienteId`, `turnoId`, `barberoId`;
  - `fecha`;
  - `estado`;
  - `subtotal`, `descuentoTotal`, `total`, `saldoPendiente`;
  - `medioPago` opcional;
  - `observacion`;
  - `stockDescontado`.
- `VentaItem` soporta:
  - `SERVICIO`;
  - `PRODUCTO`;
  - `AJUSTE`;
  - `DESCUENTO`.
- `Venta` se vincula con:
  - `Cliente`;
  - `Barbero`;
  - `Turno`;
  - `CobroCliente[]`.

Estados actuales:

- `BORRADOR`, `CONFIRMADA`, `COBRADA`, `COBRADA_PARCIAL`, `ANULADA`.

Endpoints existentes:

- `GET /ventas`: historial.
- `POST /ventas`: venta manual.
- `POST /ventas/desde-turno/:turnoId`: borrador de venta desde turno.
- `GET /ventas/:id`: detalle.
- `PATCH /ventas/:id`: edición de borrador.
- `POST /ventas/:id/confirmar`: confirmación.
- `POST /ventas/:id/cobros`: cobro.
- `POST /ventas/:id/anular`: anulación.

Reglas principales:

- Todas las rutas requieren `sales` y `requireTenant`.
- Si el rol es `BARBERO`, la venta queda acotada a su perfil o a turnos/items vinculados a su agenda.
- La venta en borrador puede editarse sólo si no tiene cobros.
- La confirmación exige al menos un item.
- Los productos vendidos deben existir, estar activos y tener `permiteVenta=true`.
- El descuento de stock ocurre al cobrar, no al crear el borrador.
- La venta desde turno crea un borrador reutilizable; si ya existe, devuelve el existente.

Impacto en caja y cuenta corriente:

- `POST /ventas/:id/cobros`:
  - confirma la venta si estaba en borrador;
  - registra `CobroCliente`;
  - crea `MovimientoCaja` vía `createCashMovement` salvo restricciones del helper;
  - crea movimiento de cuenta corriente del cliente;
  - actualiza saldo pendiente;
  - cambia el estado de la venta a `COBRADA` o `COBRADA_PARCIAL`;
  - actualiza `estadoCobro` del turno relacionado.
- `CUENTA_CORRIENTE` está contemplado en `MedioPago` y debe evitar caja inmediata según la regla de negocio general del repo.

Anulación:

- `POST /ventas/:id/anular` existe.
- No permite anular ventas con cobros registrados.
- Si hubo stock descontado, revierte inventario.
- Si había cuenta corriente generada, registra anulación contable.
- Si la venta está ligada a turno, deja `estadoCobro` del turno en `PENDIENTE`.

Qué falta para una app mobile mínima:

- El backend ya cubre casi toda la venta rápida V1.
- El gap principal no es de endpoint, sino de UX mobile y de representación de medios de pago manuales más expresivos.

### 4.3 Caja

Estado actual:

- En frontend web no existe una única `CajaPage.tsx`; las pantallas equivalentes vigentes son `CajaDiariaPage.tsx` y `CajaMensualPage.tsx`, y ambas se tomaron como base del relevamiento.

- No existe una entidad formal de apertura/cierre de caja con workflow propio.
- La caja diaria y mensual son resúmenes calculados sobre `MovimientoCaja` en estado `CONFIRMADO`.
- La web detecta “apertura” sólo por descripciones que contienen `saldo inicial` o `apertura de caja`; no es una primitiva formal del backend.

Endpoints existentes:

- `GET /caja/diaria`: resumen diario con `movimientos`, `totalIngresos`, `totalEgresos`, `saldo`, `porCategoria`, `porMedioPago`.
- `GET /caja/mensual`: resumen mensual y `porDia`.
- `GET /movimientos-caja`: listado manual.
- `POST /movimientos-caja`: alta manual.
- `GET /movimientos-caja/:id`: detalle manual.
- `PUT /movimientos-caja/:id`: edición manual.
- `DELETE /movimientos-caja/:id`: eliminación manual.

Permisos:

- `cash` para caja y movimientos.
- `requireTenant` para contexto operativo.

Scope y sucursal:

- `active` o `account`.
- `account` sólo para `OWNER` o `SUPERADMIN` en los módulos relevados.
- La sucursal activa importa para altas manuales y para vistas acotadas.

Cómo se registra hoy un cobro:

- El circuito más sólido es `POST /ventas/:id/cobros`.
- También existe `POST /clientes/:id/cobros` para cuenta corriente.
- `POST /movimientos-caja` queda para movimientos manuales operativos, no como sustituto del flujo de ventas.

Qué debería mostrar mobile V1:

- resumen del día;
- ingresos del día;
- egresos del día;
- saldo;
- listado corto de últimos movimientos;
- breakdown por medio de pago;
- acceso a alta manual sólo para roles con `cash`.

Qué no conviene tocar en V1:

- apertura/cierre formal si no existe todavía;
- arqueo avanzado;
- caja multi-sucursal rediseñada;
- conciliación compleja.

### 4.4 Medios de pago

Estructura actual:

- Existe enum compartido `MedioPago`.
- Valores vigentes después del slice 3B:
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

Capacidades actuales:

- pagos parciales: sí;
- múltiples cobros por venta: sí, vía `CobroCliente[]`;
- cuenta corriente: sí;
- observación / referencia libre: sí, mediante `observacion`;
- impacto en caja: sí, mediante `MovimientoCaja` creado desde el cobro.

Estado de la taxonomía frente al objetivo mobile V1:

- el gap de taxonomía quedó resuelto en el slice 3B;
- `QR_MERCADO_PAGO`, `CUENTA_DNI` y `POS_EXTERNO` existen como valores reales del contrato compartido;
- mobile no usa mapeos temporales para esos medios;
- `Venta.medioPago` sigue sin ser fuente de verdad para cobros mixtos; el dato correcto sigue estando en `CobroCliente[]`.

Conclusión operativa:

- La estructura soporta registro manual y pagos parciales.
- La trazabilidad real de “QR Mercado Pago”, “Cuenta DNI” y “POS externo” ya quedó cubierta sin mapeos temporales.
- No conviene hablar de QR/Point integrados antes de cerrar este registro manual.

### 4.5 Clientes

Modelado y datos útiles para mobile:

- `Cliente` ya cubre lo básico para operación móvil:
  - nombre;
  - apellido;
  - teléfono;
  - email;
  - observaciones;
  - saldo de cuenta corriente;
  - sucursal.

Endpoints existentes:

- `GET /clientes`: búsqueda por nombre, apellido, teléfono o email.
- `GET /clientes/resumen-comercial`: clientes con deuda o turnos atendidos sin facturar.
- `POST /clientes`: alta.
- `GET /clientes/:id`: detalle con turnos y ventas.
- `PUT /clientes/:id`: edición.
- `DELETE /clientes/:id`: baja lógica por `activo=false`.
- `GET /clientes/:id/cuenta-corriente`: saldo y movimientos.
- `POST /clientes/:id/cobros`: cobro de cuenta corriente.

Permisos:

- búsqueda: `customers` o cualquiera de `appointments`, `sales`, `cash`.
- creación/edición: `customers`.
- cobros de cliente: `customers` o `cash`.

Qué ya sirve para mobile V1:

- búsqueda rápida;
- detalle simple;
- alta básica;
- edición básica;
- cuenta corriente básica;
- lectura de deuda y turnos pendientes de facturar.

Qué no conviene exponer de entrada:

- toda la historia contable completa si recarga demasiado la UX;
- campos de marketing / preferencias de contacto si no forman parte del flujo operativo móvil inicial.

### 4.6 Profesionales / Barberos

Modelado actual:

- `Barbero` existe como entidad operativa.
- Tiene `usuarioId` legacy opcional.
- Además existe relación explícita más nueva mediante `BarberAccess` y `BarberInvitation`.

Hallazgo importante:

- El vínculo profesional -> usuario no depende solamente del email.
- `requireTenant` resuelve `request.tenant.barberoId` con `resolveAuthenticatedBarber`.
- Esa resolución usa `BarberAccess` activo.
- Hay tests y servicios que muestran que el acceso explícito tiene prioridad sobre el vínculo legacy por `usuarioId`.

Endpoints relevantes:

- `GET /barberos`;
- `POST /barberos`;
- `GET /barberos/:id`;
- `POST /barberos/:id/access`;
- `POST /barberos/:id/access/revoke`;
- `POST /barberos/:id/access/change-email`;
- `POST /barberos/:id/invitations`;
- `POST /barberos/:id/invitations/resend`;
- `POST /barberos/:id/invitations/revoke`;
- `POST /barberos/:id/foto` y `DELETE /barberos/:id/foto`;
- `GET /me/professional-profile`;
- `PUT /me/professional-profile`;
- `POST /me/professional-profile/foto`;
- `DELETE /me/professional-profile/foto`.

Qué implica para una app mobile profesional:

- Hay base para “app del barbero” porque el backend ya sabe acotar agenda y ventas por barbero autenticado.
- No hace falta resolver ahora un rediseño total de identidad profesional.
- Sí hace falta asumir como precondición que el acceso `BarberAccess` esté consistente en las cuentas que vayan a usar fuerte el rol `BARBERO`.

Qué se puede hacer en V1 sin resolver todo:

- agenda propia del profesional;
- detalle de turnos propios;
- marcar atendido;
- iniciar cobro / venta de su turno si el rol y el flujo comercial lo permiten.

Deuda técnica a tratar antes de una app profesional fuerte:

- backfill y consistencia de `BarberAccess` en cuentas con datos legacy;
- claridad funcional entre `usuarioId` legacy y acceso explícito;
- revisar expectativas de permisos del rol `BARBERO` para clientes y caja.

### 4.7 Roles y permisos

Roles compartidos actuales:

- `OWNER`
- `ADMIN`
- `BARBERO`
- `CAJERO`
- `STOCK`

Matriz actual de permisos:

- `OWNER`: dashboard, appointments, barbers, sales, services, inventory, cash, customers, purchases, suppliers, reports, settings.
- `ADMIN`: igual que `OWNER` en el mapa actual.
- `BARBERO`: dashboard, appointments, sales, reports.
- `CAJERO`: dashboard, appointments, sales, cash, reports.
- `STOCK`: dashboard, inventory, purchases, suppliers, reports.

Lectura funcional para mobile V1:

- `OWNER`: puede usar toda la app V1.
- `ADMIN`: puede usar toda la app V1 operativa.
- `BARBERO`: puede ver agenda propia y operar turnos/ventas dentro de su scope, pero no tiene `customers` ni `cash`.
- `CAJERO`: puede operar cobros, caja, ventas y consultar agenda.
- `STOCK`: no es rol objetivo para la V1 mobile operativa planteada.

Brechas detectadas:

- El rol `BARBERO` puede usar endpoints de `sales`, incluso cobrar venta, y eso termina impactando caja a través de `ventas/:id/cobros` aunque no tenga permiso `cash` directo.
- El rol `BARBERO` puede buscar clientes por `GET /clientes` gracias a `appointments`/`sales`, pero no crear o editar clientes porque eso sí exige `customers`.
- Para una app mobile con “cobrar turno” y “crear cliente rápido”, hay que decidir si el rol `BARBERO` entra en V1 con límites o si se exige `OWNER`/`ADMIN`/`CAJERO` para esos flujos.

Recomendación de roles para V1:

- incluir seguro: `OWNER`, `ADMIN`, `CAJERO`;
- incluir con alcance recortado: `BARBERO`;
- excluir en V1: `STOCK`.

### 4.8 Barbería activa y sucursal activa

Funcionamiento actual:

- La sesión mantiene `activeBarberiaId`, `activeSucursalId` y `allSucursales`.
- `GET /auth/me` devuelve ese contexto a frontend.
- El backend lo recibe en `request.authUser` y `requireTenant` arma `request.tenant` con:
  - `barberiaId`;
  - `sucursalId`;
  - `allSucursales`;
  - `userId`;
  - `accountId`;
  - `barberoId` si aplica;
  - `role`.

Endpoints relevantes:

- `GET /barberias`
- `GET /barberias/actual`
- `POST /barberias/seleccionar`
- `POST /sucursales/seleccionar`

Reglas clave:

- Si no hay `barberiaId`, `requireTenant` falla.
- Para crear o modificar turnos, ventas, clientes o movimientos manuales se exige sucursal concreta.
- `allSucursales` sólo está permitido para `OWNER` o `SUPERADMIN` impersonando según reglas actuales.

Implicancia mobile:

- La app mobile debe respetar el mismo contexto activo.
- No conviene rediseñar ahora multi-sucursal; sólo seleccionar contexto y operar con él.
- Si el usuario entra con una sola barbería/sucursal, la app puede evitar ruido visual.

### 4.9 Solicitudes públicas

Modelado y estado:

- Existe `PublicBookingRequest` con estado, relación a cliente, profesional, servicio, sucursal y eventual turno aprobado.
- Hay token portal seguro y notificaciones internas.

Estados actuales:

- `WAITING_WHATSAPP_CONFIRMATION`, `PENDING`, `APPROVED`, `REJECTED`, `CANCELLED`, `EXPIRED`.

Endpoints internos relevantes:

- `GET /public-booking-requests`
- `GET /public-booking-requests/:id`
- `PATCH /public-booking-requests/:id`
- `POST /public-booking-requests/:id/notify`
- `POST /public-booking-requests/:id/approve`
- `POST /public-booking-requests/:id/reject`

Endpoints públicos relacionados:

- `POST /public/landing/by-slug/:slug/booking-requests`
- `GET /public/booking-access/:token`
- `POST /public/booking-access/:token/confirm`
- `POST /public/booking-access/:token/request-change`
- `POST /public/booking-access/:token/cancel`

Capacidades actuales:

- listar;
- filtrar por estado;
- ver detalle;
- editar una solicitud pendiente;
- aprobar creando turno;
- rechazar;
- preparar reenvío manual por WhatsApp;
- reenviar email transaccional;
- marcar acciones del cliente desde portal seguro.

Qué podría entrar en Android V1:

- listado;
- detalle;
- aprobar;
- rechazar;
- reenviar comunicación;
- abrir conversación WhatsApp si existe thread o fallback.

Qué debería quedar para web por ahora:

- configuración de landing;
- settings de public booking;
- gestión más profunda del asistente y handoff;
- administración extensa del portal seguro.

### 4.10 Notificaciones

Modelo actual:

- Existe `AppNotification` persistida.
- Ya separa plano tenant y plataforma.
- Tiene `type`, `severity`, `status`, `area`, `targetUrl`, `entityType`, `entityId`, `metadata`.

Eventos operativos relevantes ya implementados:

- `APPOINTMENT_REQUEST_CREATED`
- `APPOINTMENT_REQUEST_UPDATED`
- `PUBLIC_CONTACT_RECEIVED`

Capacidades actuales:

- `GET /notifications/unread-count`
- `GET /notifications`
- `POST /notifications/:id/read`
- `POST /notifications/read-entity`
- unread count por área: sí;
- `targetUrl`: sí;
- persistencia: sí;
- polling web: sí;
- toasts web: sí.

Qué se puede reutilizar en mobile:

- bandeja de notificaciones;
- badge por área;
- navegación basada en `targetUrl` adaptando a rutas mobile propias;
- lectura por entidad para limpiar grupos al abrir detalle.

Qué falta para push nativo futuro:

- hoy no hay un flujo mobile de registro de push token nativo;
- el modelo tiene `primaryChannel` y enum `web_push`, pero no hay infraestructura de Expo push token / device registration en este slice;
- más adelante conviene agregar registro de dispositivo y estrategia de entrega push sin duplicar `AppNotification`.

## 5. Endpoints reutilizables

| Área | Endpoint | Método | Uso actual web | Reutilizable mobile sí/no | Observaciones |
| --- | --- | --- | --- | --- | --- |
| Auth/contexto | `/auth/login` | POST | login web | Sí | Base para login mobile. |
| Auth/contexto | `/auth/me` | GET | refresco de sesión y contexto | Sí | Devuelve barberías, sucursales y contexto activo. |
| Contexto tenant | `/barberias/seleccionar` | POST | cambia barbería activa | Sí | Necesario si el usuario opera varias. |
| Contexto tenant | `/sucursales/seleccionar` | POST | cambia sucursal activa | Sí | Clave para V1. |
| Turnos | `/turnos` | GET | agenda diaria | Sí | Core de Agenda / Home Hoy. |
| Turnos | `/turnos` | POST | alta de turno | Sí | Requiere sucursal concreta. |
| Turnos | `/turnos/:id` | GET | detalle | Sí | Reutilizable sin cambios. |
| Turnos | `/turnos/:id` | PATCH | edición | Sí | Soporta `forceOverlap`. |
| Turnos | `/turnos/:id/estado` | PATCH | cambio de estado | Sí | Reutilizable para acciones rápidas. |
| Turnos | `/turnos/:id/marcar-atendido` | POST | paso previo a facturación | Sí | Muy útil en mobile. |
| Turnos | `/turnos/:id/generar-movimiento` | POST | circuito legacy | No recomendado | Existe, pero no conviene basar V1 en esto. |
| Ventas | `/ventas` | GET | historial y reload facturador | Sí | Útil para historial simple. |
| Ventas | `/ventas` | POST | nueva venta manual | Sí | Ya cubre venta rápida. |
| Ventas | `/ventas/desde-turno/:turnoId` | POST | facturador desde turno | Sí | Endpoint clave para “cobrar turno”. |
| Ventas | `/ventas/:id` | GET | detalle / rehidratación | Sí | Reutilizable. |
| Ventas | `/ventas/:id` | PATCH | edición de borrador | Sí | Sólo borradores sin cobros. |
| Ventas | `/ventas/:id/confirmar` | POST | confirmación | Sí | Reutilizable. |
| Ventas | `/ventas/:id/cobros` | POST | cobro | Sí | Endpoint más importante para operación mobile. |
| Ventas | `/ventas/:id/anular` | POST | anulación | Sí, con cautela | No debería exponerse a todos los roles en V1. |
| Caja | `/caja/diaria` | GET | resumen diario | Sí | Ideal para Home Hoy / Caja del día. |
| Caja | `/caja/mensual` | GET | reporte mensual | Opcional | Más útil para owners/admins. |
| Caja | `/movimientos-caja` | GET | historial manual | Sí | Reutilizable. |
| Caja | `/movimientos-caja` | POST | alta manual | Sí | Para `cash` solamente. |
| Clientes | `/clientes` | GET | búsqueda | Sí | Fundamental para venta/turno. |
| Clientes | `/clientes` | POST | alta rápida | Sí | Reutilizable para roles con `customers`. |
| Clientes | `/clientes/:id` | GET | detalle | Sí | Reutilizable. |
| Clientes | `/clientes/:id` | PUT | edición | Sí | Reutilizable. |
| Clientes | `/clientes/resumen-comercial` | GET | tablero comercial | Opcional | Puede servir para una pantalla comercial simple. |
| Clientes | `/clientes/:id/cuenta-corriente` | GET | deuda y movimientos | Sí | Útil para detalle simple. |
| Clientes | `/clientes/:id/cobros` | POST | cobro CC | Sí | Reutilizable para roles autorizados. |
| Barberos | `/barberos` | GET | agenda, filtros, ABM | Sí | Fundamental para agenda y asignaciones. |
| Barberos | `/me/professional-profile` | GET | perfil de profesional | Sí | Útil para futura app fuerte de barbero. |
| Barberos | `/me/professional-profile` | PUT | perfil propio | Opcional | No bloquea V1 operativa. |
| Servicios | `/servicios` | GET | lookup para turnos/ventas | Sí | Necesario para alta y cobro. |
| Productos | `/productos` | GET | lookup en ventas | Sí, opcional | Sólo si la V1 incluye productos. |
| Solicitudes públicas | `/public-booking-requests` | GET | listado | Sí | Buena candidata para mobile V1. |
| Solicitudes públicas | `/public-booking-requests/:id` | GET | detalle | Sí | Reutilizable. |
| Solicitudes públicas | `/public-booking-requests/:id` | PATCH | edición | Sí, con alcance | Puede quedar para roles operativos altos. |
| Solicitudes públicas | `/public-booking-requests/:id/approve` | POST | aprobar solicitud | Sí | Acción mobile posible. |
| Solicitudes públicas | `/public-booking-requests/:id/reject` | POST | rechazar solicitud | Sí | Acción mobile posible. |
| Solicitudes públicas | `/public-booking-requests/:id/notify` | POST | reenviar email/WhatsApp | Sí | Reutilizable. |
| Notificaciones | `/notifications/unread-count` | GET | badges | Sí | Base para badge mobile. |
| Notificaciones | `/notifications` | GET | bandeja | Sí | Reutilizable. |
| Notificaciones | `/notifications/:id/read` | POST | marcar leída | Sí | Reutilizable. |
| Notificaciones | `/notifications/read-entity` | POST | limpiar grupo | Sí | Reutilizable. |

## 6. Modelos reutilizables

| Modelo | Uso actual | Sirve para mobile V1 | Brecha detectada |
| --- | --- | --- | --- |
| `Turno` | agenda operativa | Sí | No hay endpoint agregado “home hoy”. |
| `Venta` | documento comercial y cobro | Sí | `medioPago` en cabecera no alcanza para cobro mixto; usar `cobros`. |
| `VentaItem` | servicio/producto/ajuste/descuento | Sí | Ninguna bloqueante para V1. |
| `CobroCliente` | cobros parciales y mixtos | Sí | Falta mejor taxonomía de medios manuales. |
| `MovimientoCaja` | caja diaria/mensual y manual | Sí | No hay apertura/cierre formal. |
| `Cliente` | agenda, ventas, deuda | Sí | Algunos roles no pueden crear/editar. |
| `Barbero` | agenda, asignación, perfil | Sí | Convivencia con vínculo legacy. |
| `BarberAccess` | vínculo usuario-profesional | Sí | Requiere consistencia para app profesional fuerte. |
| `PublicBookingRequest` | solicitudes públicas | Sí | Mobile puede consumir, pero parte del ecosistema sigue mejor en web. |
| `AppNotification` | notificaciones persistidas | Sí | Falta device registration para push nativo futuro. |

## 7. Gaps mínimos para app Android V1

### gaps bloqueantes

- Definir alcance real por rol para V1, especialmente `BARBERO`:
  - hoy puede usar ventas y agenda propia;
  - no puede crear/editar clientes;
  - no tiene permiso `cash`, aunque cobrar venta impacta caja por el endpoint de ventas.
- Acordar que el flujo oficial para “cobrar turno” será `turno -> venta borrador -> cobro`, y no el endpoint legacy de movimiento directo desde turno.
- Validar consistencia de `BarberAccess` en cuentas que quieran usar fuerte el rol `BARBERO` en mobile.

### gaps deseables

- Endpoint agregado tipo “Home Hoy” que resuma agenda, caja, solicitudes públicas y notificaciones sin múltiples requests.
- DTO mobile-friendly para historial resumido de ventas y clientes.
- Registro nativo de dispositivo para push futuro.
- Analítica operativa simple por profesional y por día.

### gaps que NO deben resolverse ahora

- integración real con Mercado Pago QR;
- integración real con Mercado Pago Point;
- integración automática con Cuenta DNI;
- rediseño multi-sucursal;
- rediseño de permisos;
- refactor de pagos SaaS;
- Rebill / provider selection / suscripciones SaaS.

## 8. Propuesta de arquitectura mobile

Estructura sugerida, sin implementar todavía:

- `apps/mobile`
- `packages/api-client`
- `packages/design-tokens`
- `packages/shared`
- `packages/mobile-ui` o `apps/mobile/src/ui`

Criterio:

- `apps/mobile`
  - app Expo / React Native;
  - navegación;
  - screens;
  - estado de sesión local;
  - integración con notificaciones nativas.
- `packages/api-client`
  - clientes HTTP desacoplados por dominio;
  - manejo unificado de auth, refresh, errores y DTOs;
  - reutilizable entre mobile y futuros clientes.
- `packages/design-tokens`
  - colores, tipografías, spacing, radios, sombras, motion tokens.
- `packages/shared`
  - conservar enums, esquemas Zod y helpers ya compartidos con web/api.
- `packages/mobile-ui` o `apps/mobile/src/ui`
  - componentes BF específicos de React Native.

API client futuro sugerido:

- `authClient`
  - `/auth/login`, `/auth/me`, `/barberias/seleccionar`, `/sucursales/seleccionar`
- `appointmentsClient`
  - `/turnos`, `/turnos/:id`, `/turnos/:id/estado`, `/turnos/:id/marcar-atendido`
- `salesClient`
  - `/ventas`, `/ventas/desde-turno/:turnoId`, `/ventas/:id`, `/ventas/:id/confirmar`, `/ventas/:id/cobros`, `/ventas/:id/anular`
- `cashClient`
  - `/caja/diaria`, `/caja/mensual`, `/movimientos-caja`
- `customersClient`
  - `/clientes`, `/clientes/:id`, `/clientes/resumen-comercial`, `/clientes/:id/cuenta-corriente`, `/clientes/:id/cobros`
- `barbersClient`
  - `/barberos`, `/me/professional-profile`
- `publicBookingRequestsClient`
  - `/public-booking-requests`, `/public-booking-requests/:id`, `/public-booking-requests/:id/approve`, `/public-booking-requests/:id/reject`, `/public-booking-requests/:id/notify`
- `notificationsClient`
  - `/notifications`, `/notifications/unread-count`, `/notifications/:id/read`, `/notifications/read-entity`

## 9. Propuesta de pantallas V1

| Pantalla | Rol | Objetivo | Endpoints | Acciones | Brechas |
| --- | --- | --- | --- | --- | --- |
| Login | todos los roles incluidos | autenticar y cargar sesión | `/auth/login`, `/auth/me` | iniciar sesión | definir persistencia segura con SecureStore |
| Selección barbería/sucursal | multi-contexto | fijar contexto operativo activo | `/barberias/seleccionar`, `/sucursales/seleccionar` | cambiar barbería/sucursal | decidir UX cuando sólo existe una opción |
| Home Hoy | OWNER, ADMIN, CAJERO, BARBERO | ver panorama rápido del día | `/turnos`, `/caja/diaria`, `/notifications/unread-count`, `/public-booking-requests` | abrir agenda, cobrar, ver solicitudes | no existe endpoint agregado |
| Agenda / Turnos | OWNER, ADMIN, CAJERO, BARBERO | operar agenda diaria | `/turnos`, `/barberos`, `/clientes`, `/servicios` | ver, crear, editar, cambiar estado | board web es rico; mobile necesita simplificación |
| Detalle de turno | OWNER, ADMIN, CAJERO, BARBERO | consultar y accionar sobre un turno | `/turnos/:id`, `/turnos/:id/estado`, `/turnos/:id/marcar-atendido` | confirmar, cancelar, marcar atendido, cobrar | cuidar permisos del rol `BARBERO` |
| Cobrar turno | OWNER, ADMIN, CAJERO, BARBERO acotado | convertir turno en venta y cobrar | `/ventas/desde-turno/:turnoId`, `/ventas/:id/cobros`, `/ventas/:id/confirmar` | agregar items, registrar cobros | medios manuales insuficientemente expresivos |
| Nueva venta rápida | OWNER, ADMIN, CAJERO, BARBERO acotado | vender sin turno | `/ventas`, `/clientes`, `/barberos`, `/servicios`, `/productos` | crear venta, agregar cobros | decidir si incluir productos en V1 inicial |
| Clientes / búsqueda | OWNER, ADMIN, CAJERO, BARBERO consulta | buscar cliente | `/clientes` | buscar y seleccionar | `BARBERO` no puede alta/edición |
| Detalle simple de cliente | OWNER, ADMIN, CAJERO | ver contacto y deuda | `/clientes/:id`, `/clientes/:id/cuenta-corriente` | ver deuda, cobrar CC | definir cuánto historial mostrar |
| Solicitudes públicas | OWNER, ADMIN, BARBERO | operar solicitudes entrantes | `/public-booking-requests`, `/notifications/read-entity` | listar, filtrar, abrir detalle | depende de feature `PUBLIC_BOOKING` |
| Detalle de solicitud | OWNER, ADMIN, BARBERO | resolver una solicitud | `/public-booking-requests/:id`, `/approve`, `/reject`, `/notify` | aprobar, rechazar, reenviar | edición completa puede quedar limitada |
| Notificaciones | OWNER, ADMIN, CAJERO, BARBERO | ver eventos operativos persistidos | `/notifications`, `/notifications/unread-count`, `/notifications/:id/read` | abrir, marcar leída | push nativo no resuelto todavía |

## 10. UI / Sistema visual

Lineamientos de estética:

- mobile-first real;
- superficies visuales claras, rápidas y táctiles;
- cards grandes con jerarquía de acción;
- bottom tabs para navegación principal;
- bottom sheets para filtros, acciones y selección de medio de pago;
- chips de estado fuertes y consistentes;
- feedback visual y háptico en acciones críticas;
- motion corta y funcional, sin ornamentación excesiva.

Inspiración de principios, no de marca:

- MercadoLibre: flujo de cobro ordenado, jerarquía clara, resumen financiero entendible.
- PedidosYa: home visual, cards grandes, estados operativos rápidos.
- YPF: quick actions visibles, identidad fuerte y navegación simple.

Librerías sugeridas:

- NativeWind
- `@gorhom/bottom-sheet`
- `react-native-reanimated`
- `react-native-gesture-handler`
- `@shopify/flash-list`
- `expo-linear-gradient`
- `expo-blur`
- `lucide-react-native`
- `lottie-react-native`
- `expo-haptics`
- TanStack Query
- React Hook Form + Zod
- SecureStore
- AsyncStorage

Componentes BF sugeridos:

- `BFScreen`
- `BFHeader`
- `BFBottomTabs`
- `BFCard`
- `BFButton`
- `BFChip`
- `BFMetricCard`
- `BFTurnCard`
- `BFSaleCard`
- `BFPaymentMethodCard`
- `BFBottomSheet`
- `BFTextInput`
- `BFEmptyState`
- `BFAvatar`
- `BFStatusBadge`

## 11. Roadmap de pagos operativos

### V1 manual

Registro manual de:

- Efectivo
- Transferencia
- Mercado Pago manual
- QR Mercado Pago manual
- Cuenta DNI manual
- Tarjeta externa / POS externo
- Otro

Criterio:

- el backend actual ya soporta cobros manuales y pagos parciales;
- el foco es cerrar trazabilidad manual consistente;
- no guardar credenciales de providers en la app.

### V2 QR Mercado Pago integrado

- cada salón conecta su propia cuenta;
- backend crea orden;
- webhook confirma;
- venta y caja sólo se actualizan cuando confirma backend;
- idempotencia obligatoria.

### V3 Mercado Pago Point integrado

- backend crea order para terminal;
- app selecciona terminal y dispara el flujo;
- terminal cobra;
- webhook confirma;
- venta y caja se actualizan sólo por confirmación backend.

### V4 señas / anticipos

- anticipo parcial;
- no-show protection;
- conciliación contra venta final;
- reglas de reversa y auditoría.

### V5 Cuenta DNI sólo si hay API formal

- mantener manual mientras no exista convenio o integración soportable;
- nunca prometer automatización sin base formal.

Reglas transversales futuras:

- no guardar tokens de Mercado Pago en la app;
- no exponer access tokens en frontend;
- backend siempre como intermediario;
- webhook/sync como fuente de verdad;
- idempotencia obligatoria;
- auditoría obligatoria;
- no mezclar pagos del salón con suscripciones SaaS.

## 12. Riesgos

- Duplicar lógica de negocio entre web y mobile en vez de reutilizar backend.
- Crear un circuito paralelo de cobros fuera de `ventas/:id/cobros`.
- Mezclar cobros operativos del salón con pagos SaaS de la plataforma.
- Romper caja por usar movimientos manuales como sustituto del flujo comercial.
- No respetar permisos y exponer acciones a roles no previstos.
- Depender de datos legacy de `usuarioId` en vez de validar `BarberAccess`.
- Sobrecargar V1 con UX o integraciones de pago prematuras.
- Empezar por providers externos antes de validar el circuito manual.

## 13. Recomendación final

Qué construir primero:

- una V1 Android enfocada en `OWNER`, `ADMIN` y `CAJERO`, con `BARBERO` en modo acotado;
- primero: login, contexto activo, home hoy, agenda, detalle de turno, cobrar turno, venta rápida, búsqueda de clientes, solicitudes públicas y notificaciones.

Qué reutilizar:

- el backend actual de turnos, ventas, caja, clientes, barberos, solicitudes públicas y notificaciones;
- contratos compartidos de roles, estados y validaciones;
- el flujo oficial `turno -> venta -> cobro`.

Qué no tocar:

- SaaS billing;
- Mercado Pago SaaS;
- Rebill;
- provider selection;
- suscripciones;
- rediseño multi-sucursal;
- integraciones QR/Point en esta fase.

Qué gaps conviene resolver antes de implementar la app:

- definir alcance por rol, especialmente `BARBERO`;
- decidir representación UX y de contrato para medios manuales hoy faltantes;
- validar consistencia de `BarberAccess` en cuentas objetivo;
- acordar que el circuito legacy de turno -> movimiento directo no será la base del mobile.

Prompt / ticket recomendado a seguir:

- “Diseñar la arquitectura inicial de `apps/mobile` y `packages/api-client` para Android con Expo Development Build, autenticación contra `/auth/login` y `/auth/me`, manejo de `activeBarberiaId`/`activeSucursalId`, navegación base, TanStack Query y UI kit BF, implementando sólo Login, selección de contexto y Home Hoy sin tocar backend productivo.”

## 14. Próxima documentación post implementación

Cuando se implemente la app o el primer slice mobile, documentar en:

- `docs/agentes-junio-2026/13-mobile-android-turnos-cobros-implementacion.md`

Nombre sugerido:

- `13 — Mobile Android: Turnos, Cobros y Operación Diaria`

No se crea ese documento en este relevamiento.

## 15. Slice inicial mobile foundation

Qué se creó:

- `apps/mobile` como app Expo + React Native + TypeScript dentro del monorepo.
- `packages/api-client` como capa inicial reutilizable para auth y cambio de contexto.
- navegación base con pantallas de:
  - Login;
  - Cargando sesión;
  - Selección de contexto;
  - Home Hoy.
- persistencia segura de token con `expo-secure-store`.
- componentes visuales base:
  - `BFScreen`;
  - `BFHeader`;
  - `BFCard`;
  - `BFButton`;
  - `BFChip`;
  - `BFMetricCard`;
  - `BFEmptyState`;
  - `BFStatusBadge`.

Estructura de carpetas:

- `apps/mobile/`
  - `src/app`
  - `src/api`
  - `src/auth`
  - `src/hooks`
  - `src/navigation`
  - `src/screens`
  - `src/theme`
  - `src/ui`
- `packages/api-client/`
  - `src/authClient.ts`
  - `src/contextClient.ts`
  - `src/httpClient.ts`
  - `src/types.ts`
  - `src/index.ts`

Librerías agregadas:

- Expo / React Native base del scaffold.
- `expo-dev-client`.
- `expo-secure-store`.
- `@react-navigation/native`.
- `@react-navigation/native-stack`.
- `react-native-gesture-handler`.
- `react-native-safe-area-context`.
- `react-native-screens`.
- `@tanstack/react-query`.
- `react-hook-form`.
- `@hookform/resolvers`.
- `zod`.

Endpoints consumidos:

- reales en `packages/api-client`:
  - `POST /auth/login`;
  - `GET /auth/me`;
  - `POST /barberias/seleccionar`;
  - `POST /sucursales/seleccionar`.
- reales en Home Hoy:
  - `GET /turnos` con fecha de hoy;
  - `GET /notifications/unread-count`;
  - `GET /caja/diaria`.

Qué quedó real:

- login;
- restauración de sesión desde token seguro;
- cambio de barbería;
- cambio de sucursal;
- Home Hoy con lectura real de agenda, notificaciones y caja cuando el rol lo permite.

Qué quedó mockeado o simplificado:

- acciones rápidas de Home Hoy sólo visuales, sin navegación funcional a módulos completos;
- no hay agenda completa mobile todavía;
- no hay ventas ni cobros;
- no hay clientes ni solicitudes públicas navegables;
- no hay push nativo;
- no hay persistencia de preferencias no sensibles todavía.

Cómo correr la app:

1. Instalar dependencias del monorepo.
2. Construir `@barberos/api-client` si el workspace todavía no está compilado.
3. Ejecutar la app mobile.

Comandos sugeridos:

```bash
npm install
npm run build -w @barberos/api-client
npm run android:mobile
```

Configuración de API:

- por defecto la app usa `http://10.0.2.2:4000/api`, pensado para Android Emulator;
- para otros entornos, definir `EXPO_PUBLIC_API_URL`.

Limitaciones actuales:

- no hay dev build configurado con plugins adicionales fuera de `expo-secure-store`, pero la base ya es compatible con Expo Development Build;
- no hay estrategia de refresh token;
- `Home Hoy` compone varios endpoints en cliente, todavía sin endpoint agregado dedicado;
- si el rol no tiene permiso de caja, el bloque de caja se degrada a estado informativo.

Próximo slice recomendado:

- implementar Agenda / Turnos mobile con listado del día, detalle de turno, cambio de estado y marcar atendido, reutilizando el mismo contexto de sesión y los componentes BF ya creados.

## 16. Slice 2 mobile agenda

Fecha:

- 2026-07-09.

Archivos principales:

- `packages/api-client/src/appointmentsClient.ts`
- `packages/api-client/src/types.ts`
- `apps/mobile/src/api/appointmentsApi.ts`
- `apps/mobile/src/hooks/useAppointmentsToday.ts`
- `apps/mobile/src/hooks/useAppointmentDetail.ts`
- `apps/mobile/src/screens/AgendaScreen.tsx`
- `apps/mobile/src/screens/AppointmentDetailScreen.tsx`
- `apps/mobile/src/ui/BFTurnCard.tsx`
- `apps/mobile/src/navigation/RootNavigator.tsx`
- `docs/agentes-junio-2026/13-mobile-android-turnos-cobros-implementacion.md`

Endpoints usados:

- `GET /turnos`
- `GET /turnos/:id`
- `PATCH /turnos/:id/estado`
- `POST /turnos/:id/marcar-atendido`

Validaciones:

- `npm run build -w @barberos/api-client`
- `npm run typecheck -w @barberos/mobile`

Limitaciones:

- no incluye cobro de turno ni ventas;
- no incluye edición avanzada ni alta de turnos;
- no incluye clientes completos ni solicitudes públicas completas;
- las acciones operativas quedan limitadas a cambio simple de estado y marcar atendido.

Próximo paso:

- implementar el slice de cobrar turno con venta desde turno y medios manuales, reutilizando `POST /ventas/desde-turno/:turnoId` y `POST /ventas/:id/cobros`.

## 17. Slice 3 mobile cobrar turno

Fecha:

- 2026-07-09.

Archivos principales:

- `packages/api-client/src/salesClient.ts`
- `packages/api-client/src/types.ts`
- `apps/mobile/src/api/salesApi.ts`
- `apps/mobile/src/screens/AppointmentChargeScreen.tsx`
- `apps/mobile/src/screens/AppointmentDetailScreen.tsx`
- `apps/mobile/src/navigation/RootNavigator.tsx`
- `docs/agentes-junio-2026/13-mobile-android-turnos-cobros-implementacion.md`

Endpoints usados:

- `POST /ventas/desde-turno/:turnoId`
- `GET /ventas/:id`
- `POST /ventas/:id/cobros`

Validaciones:

- `npm run build -w @barberos/api-client`
- `npm run typecheck -w @barberos/mobile`

Limitaciones:

- no se implementó todavía venta rápida sin turno;
- no se implementó anulación ni edición completa de ventas;
- no se creó query separada de caja diaria porque Home Hoy ya compone ese dato.

## 18. Slice 3B — Medios de pago reales para cobro mobile

Fecha:

- 2026-07-09.

Objetivo:

- corregir el slice 3 para eliminar el mapeo temporal de medios manuales y formalizar los valores reales del contrato compartido.

Resultado:

- `QR_MERCADO_PAGO`, `CUENTA_DNI` y `POS_EXTERNO` quedaron como valores reales de `MedioPago`;
- mobile envía esos valores al backend sin mapearlos a `MERCADO_PAGO`, `TRANSFERENCIA` ni `POSTNET`;
- `POSTNET` fue reemplazado por `POS_EXTERNO` mediante migración Prisma formal.

Impacto:

- backend, shared, web y mobile quedaron alineados en la misma taxonomía;
- caja y ventas muestran labels consistentes;
- no se avanzó a venta rápida ni a integraciones reales con QR, Point o Cuenta DNI.

Próximo paso:

- implementar slice mobile de venta rápida sin turno y, si hace falta, desacoplar un `salesClient` más completo con edición de borrador y anulación controlada.

## 19. Tests focales de medios de pago

Fecha:

- 2026-07-09.

Tests agregados:

- `apps/api/src/modules/ventas.payment-methods.test.ts`
- `packages/shared/src/medio-pago.test.ts`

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

Resultado:

- el flujo `turno -> venta -> cobro -> caja` quedó cubierto para `QR_MERCADO_PAGO`, `CUENTA_DNI`, `POS_EXTERNO` y `CUENTA_CORRIENTE`;
- `CUENTA_CORRIENTE` sigue sin generar movimiento inmediato de caja;
- el caso parcial quedó cubierto con `QR_MERCADO_PAGO`;
- no queda protegido ningún mapeo temporal porque los tests verifican los valores reales persistidos y expuestos por caja.

Próximos pasos:

- si se amplía la operación comercial mobile, sumar tests equivalentes para venta rápida sin turno y para anulación controlada.

## 20. Tests focales de anulación de ventas

Fecha:

- 2026-07-09.

Tests agregados:

- `apps/api/src/modules/ventas.cancellation.test.ts`

Casos cubiertos:

- anulación de venta borrador desde turno sin cobros;
- anulación de venta confirmada sin cobros;
- rechazo de anulación de venta cobrada;
- rechazo de anulación de venta con cobro parcial;
- venta con producto sin cobros para comprobar que no se revierta stock si `stockDescontado` nunca se activó;
- venta cobrada por `CUENTA_CORRIENTE` para confirmar rechazo de anulación y consistencia de cuenta corriente.

Resultado:

- el backend ya tiene blindaje focal sobre la regla central de anulación: no se anulan ventas con cobros registrados;
- la anulación válida deja la venta en `ANULADA`, resetea `saldoPendiente` y devuelve `turno.estadoCobro` a `PENDIENTE` cuando aplica;
- la anulación de una venta confirmada sin cobros deja trazabilidad contable con `VENTA_A_CREDITO` y `ANULACION`;
- no aparecen reversiones de stock falsas en ventas con productos que todavía no descontaron inventario;
- `CUENTA_CORRIENTE` sigue fuera de caja inmediata, pero no por eso habilita anulación una vez que existe el cobro.

Comandos ejecutados:

- `npm run test:file -- src/modules/ventas.cancellation.test.ts`
- `npm run build -w @barberos/shared`
- `npm run prisma:generate`
- `npx prisma validate`
- `npm run build -w @barberos/api`
- `npm run build -w @barberos/api-client`
- `npm run typecheck -w @barberos/mobile`
- `npm run build -w @barberos/web`

## 21. Slice 4 mobile venta rápida sin turno

Fecha:

- 2026-07-09.

Alcance:

- venta simple de mostrador sin turno previo;
- selección de cliente existente;
- selección de profesional;
- selección de un servicio;
- cobro inmediato con medios reales del contrato;
- refresco de Home Hoy al completar la operación.

Archivos principales:

- `apps/mobile/src/screens/QuickSaleScreen.tsx`
- `apps/mobile/src/screens/HomeTodayScreen.tsx`
- `apps/mobile/src/navigation/RootNavigator.tsx`
- `apps/mobile/src/navigation/types.ts`
- `apps/mobile/src/api/lookupsApi.ts`
- `apps/mobile/src/api/salesApi.ts`
- `apps/mobile/src/ui/BFPaymentMethodCard.tsx`
- `apps/mobile/src/ui/BFMoneyInput.tsx`
- `apps/mobile/src/ui/BFSuccessState.tsx`
- `apps/mobile/src/ui/BFInlineNotice.tsx`
- `packages/api-client/src/salesClient.ts`
- `packages/api-client/src/customersClient.ts`
- `packages/api-client/src/barbersClient.ts`
- `packages/api-client/src/servicesClient.ts`
- `packages/api-client/src/types.ts`

Endpoints usados:

- `GET /clientes`
- `GET /barberos`
- `GET /servicios`
- `POST /ventas`
- `GET /ventas/:id`
- `POST /ventas/:id/cobros`

Validaciones:

- `npm run build -w @barberos/api-client`
- `npm run typecheck -w @barberos/mobile`
- `npm run build -w @barberos/shared`
- `npm run build -w @barberos/api`
- `npm run build -w @barberos/web`

Próximos pasos:

- sumar venta rápida multi-item sólo si la UX mobile sigue simple;
- evaluar búsqueda de clientes con debounce o paginado si aparecen barberías con catálogos muy grandes;
- si se habilita continuidad comercial más rica, agregar detalle o reintento explícito de borradores de venta rápida sin abrir todavía anulación mobile.

## 22. Slice 4B mobile cliente opcional y alta rápida

Fecha:

- 2026-07-09.

Alcance:

- venta rápida con cliente existente;
- alta rápida de cliente dentro de `QuickSaleScreen` usando el contrato actual de `POST /clientes`.
- este slice quedó luego reemplazado por la decisión final de cliente obligatorio en venta rápida.

Archivos principales:

- `apps/mobile/src/screens/QuickSaleScreen.tsx`
- `apps/mobile/src/api/lookupsApi.ts`
- `apps/mobile/src/ui/BFTextInput.tsx`
- `packages/api-client/src/customersClient.ts`
- `packages/api-client/src/types.ts`
- `packages/api-client/src/index.ts`

Endpoints usados:

- `GET /clientes`
- `POST /clientes`
- `POST /ventas`
- `GET /ventas/:id`
- `POST /ventas/:id/cobros`

Validaciones:

- `npm run build -w @barberos/api-client`
- `npm run typecheck -w @barberos/mobile`
- `npm run build -w @barberos/shared`
- `npm run build -w @barberos/api`
- `npm run build -w @barberos/web`

Nota de contrato real:

- en esta etapa intermedia `POST /ventas` aceptaba `clienteId` opcional y por eso se había podido implementar consumidor final sin backend;
- `POST /clientes`, en cambio, seguía dependiendo de un contrato y modelo Prisma que exigían `apellido` y `telefono`;
- esa lectura quedó desactualizada por la decisión final posterior: mobile dejó de permitir ventas sin cliente y las altas nuevas pasaron a exigir también `email` válido.

Próximos pasos:

- si la operación lo justifica, sumar un resumen final más fuerte de venta creada + cliente creado para reintentos posteriores sin duplicaciones;
- recién después evaluar multi-servicio simple dentro de la misma venta rápida.

## 23. Decisión final: cliente obligatorio en venta rápida mobile

Fecha:

- 2026-07-09.

Decisión de producto:

- se elimina `Consumidor final` de `QuickSaleScreen`;
- toda venta rápida mobile debe quedar asociada a un cliente real;
- mobile nunca debe enviar `clienteId = null` al crear la venta;
- la alta rápida de cliente exige `nombre`, `apellido`, `telefono` y `email` válido.

Implementación:

- `apps/mobile/src/screens/QuickSaleScreen.tsx` quedó reducido a dos modos: buscar cliente existente o crear cliente;
- `packages/shared/src/index.ts` endurece `clienteSchema.email` como obligatorio y válido;
- `apps/api/src/modules/clientes.ts` deja de persistir `null` para nuevas altas y ediciones operativas de clientes;
- `apps/web/src/pages/ClientesPage.tsx` alinea la UX de alta/edición con email obligatorio y deja visible que los `null` existentes son legado.

Compatibilidad:

- no se cambió Prisma en este slice para no forzar una migración riesgosa sobre datos históricos;
- `Cliente.email` sigue nullable en base para compatibilidad legacy, pero nuevas altas y ediciones operativas ya no aceptan vacío;
- `POST /ventas` sigue tolerando `clienteId` opcional a nivel backend general, pero mobile dejó de depender de esa permisividad.

Validaciones ejecutadas:

- `npm run test:file -w @barberos/api -- src/modules/clientes.contract.test.ts`
- `npm run typecheck -w @barberos/mobile`
- `npm run build -w @barberos/api`
- `npm run build -w @barberos/web`

## 24. Cliente obligatorio en POST /ventas

Fecha:

- 2026-07-09.

Decisión:

- `POST /ventas` pasa a exigir `clienteId` para toda nueva venta manual;
- no se permiten `clienteId` ausente, `null`, vacío o inventado;
- no se introduce `Cliente Mostrador`, `Consumidor final` ni copia de datos de cliente dentro de `Venta`.

Contrato final:

- el backend usa `ventaManualSchema` para `POST /ventas`;
- el flujo manual exige cliente real y mantiene también la exigencia de al menos un item;
- `POST /ventas/desde-turno/:turnoId` no cambia y sigue resolviendo cliente desde el turno.

Tests:

- `apps/api/src/modules/ventas.manual-client.test.ts`;
- alta manual con cliente real;
- rechazo sin `clienteId`;
- rechazo con `clienteId = null`;
- rechazo con `clienteId` inexistente;
- continuidad del flujo `POST /ventas/desde-turno/:turnoId`.

Prisma:

- no se modificó Prisma en este slice;
- `Venta.clienteId` sigue nullable en base sólo por compatibilidad legacy, no como contrato de nuevas ventas manuales.

Próximos pasos:

- evaluar si conviene endurecer también el editado de borradores legacy sin cliente cuando aparezcan en web;
- si más adelante se limpia histórico y migración resulta segura, reevaluar hacer obligatorio `Venta.clienteId` también en Prisma.

## 25. Cliente obligatorio en ventas editadas o confirmadas

Fecha:

- 2026-07-09.

Contrato final:

- una venta manual legacy sin cliente puede seguir existiendo en base, pero no puede avanzar;
- `PATCH /ventas/:id` rechaza dejar una venta manual sin cliente;
- `POST /ventas/:id/confirmar` rechaza una venta manual sin cliente;
- `POST /ventas/:id/cobros` rechaza una venta manual sin cliente;
- `POST /ventas/desde-turno/:turnoId` no cambia y sigue dependiendo del cliente del turno.

Legacy sin cliente:

- el camino admitido es corregir el borrador agregando `clienteId` válido;
- una vez corregida, la venta puede confirmarse y cobrarse con el flujo normal;
- no se introduce cliente ficticio ni se escriben datos del cliente dentro de `Venta`.

Tests:

- ampliación de `apps/api/src/modules/ventas.manual-client.test.ts`;
- rechazo de edición legacy sin cliente;
- corrección exitosa agregando cliente;
- rechazo de confirmación sin cliente;
- rechazo de cobro sin cliente;
- continuidad de venta con cliente y continuidad del flujo desde turno.

Próximos pasos:

- evaluar si conviene mostrar etiqueta explícita de `legacy sin cliente` en el historial web para facilitar saneamiento operativo;
- si en el futuro se limpia el histórico y la migración es segura, reevaluar volver obligatorio `Venta.clienteId` también en Prisma.
