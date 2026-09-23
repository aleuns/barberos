# Estado y próximo paso

Última actualización: 2026-09-23

## Checkpoint activo: R1–R5 de auditoría conversacional cerrados localmente; piloto y GO global pendientes

La revisión actual está en el [informe de auditoría final](./relevamientos/2026-09-11-auditoria-final-conversacional.md). Los diez cortes previos existen como commits locales hasta `6591b53`; R1 (`0f96ebe`) cerca la transición inbound WAHA ACCOUNT, R2 (`61d9bbe`) unifica la exclusión persistente de agenda por profesional/día y R3 centraliza las notificaciones de Turno en `AppointmentNotificationIntent`, sin push ni deploy. Creación, confirmación, cancelación y reprogramación persisten su intención dentro de la transacción del Turno; el sweep de recordatorios sólo crea intenciones y la entrega durable resuelve WAHA/Meta fuera de la transacción. La identidad es semántica y no cambia por teléfono, canal o provider. Reprogramación y cancelación invalidan recordatorios futuros. Meta fuera de ventana conserva `META_TEMPLATE_REQUIRED_NOT_CONFIGURED`. Las focales R3 aprobaron 3/3, 10/10, 17/17 y 18/18; build API y `git diff --check` aprobaron. La API completa histórica y las pruebas web históricas siguen con los fallos preexistentes documentados, fuera de R3.

No existen cuentas reales, según el usuario. R5 cierra la carrera local WAHA: una toma humana o respuesta manual cancela el bot que no haya cruzado `transportStartedAt`; después de ese marker conserva el resultado observable y no afirma una cancelación remota. El veredicto operativo permanece **NO-GO** hasta piloto y revisión final de los límites conocidos. R4 hace operable UNKNOWN dentro del Inbox mediante una alerta, detalle y confirmación auditada de MARK_SENT, RETRY o DISCARD; RETRY advierte que puede duplicar un mensaje. No prueba retrospectivamente la entrega del proveedor y no agrega un panel de intenciones BLOCKED. Meta continúa sin templates implementados. No habilitar clientes reales basándose en los resúmenes previos.

R1–R5 se cierran en commits locales exclusivos. Los cambios restantes de la auditoría continúan sin stage y los dos documentos ajenos se preservan fuera de estos commits. Siguiente paso: piloto aislado, revisión de límites P2 y decisión GO antes de habilitar cuentas reales.

## Registro histórico de los cortes anteriores

Se cerró el diagnóstico local de arquitectura multicanal sobre `b5143953ccc168201fb78324b87f02bdab251e1e`; está documentado en el [relevamiento fechado](./relevamientos/2026-09-08-arquitectura-conversacional-multicanal.md). El análisis comprobó flujos de landing, WAHA, Meta e inbox, pero no validó producción.

El **PR 1** quedó completado en `edbabf0`: exige `cuentaId` y `barberiaId` del tenant antes de mutar `take`, `resolve` y `return-to-bot`, conserva el 404 genérico y no usa `sucursalId` para crear permisos nuevos. La prueba focal aprobó 7/7 sobre `barberia_manager_test`.

El **PR 2** quedó completado en `3326c3b`: el asistente de landing ya no busca, revela ni cancela Turnos basándose sólo en un teléfono declarado; deriva al personal y conserva el portal por token como vía pública autorizada. El webhook Meta rechaza y audita un POST cuando falta `appSecret`, antes de ingerir datos.

El **PR 3** quedó completado en `38e6c8a`: el widget envía `actionId` opcional junto con texto y el backend usa IDs para opciones vigentes, manteniendo fallback legacy.

El **PR 4** quedó completado en `4cf4397`: elimina la recursión de `Reservar otro turno`, conserva una sola entrada INBOUND real, ignora keepalive como dato, valida teléfono de handoff y usa sólo `/messages` desde el widget.

El **PR 5** queda implementado en el commit local `fix: coordinate WhatsApp bot handoff with inbox mode`. `ConversationThread.mode` es la autoridad de atención humana para WhatsApp `ACCOUNT` de reservas: `HANDOFF_REQUESTED`, `HUMAN_ACTIVE` y `RESOLVED` silencian el bot; sólo `BOT_ACTIVE` y `WAITING_USER` permiten procesar. `take` y los mensajes del personal mantienen esa pausa; `resolve` no reanuda el bot. Sólo `return-to-bot` vuelve el thread a `WAITING_USER` y adapta la sesión: conserva un paso de reserva guardado como reanudable o la reinicia en `STARTED` si no es seguro recuperarlo. `HANDED_TO_HUMAN` se conserva como compatibilidad legacy y sigue silenciando. Se aplicó en WAHA y Meta `ACCOUNT`, sin cambiar el bot `PLATFORM`, selección de proveedor, contratos HTTP, UI o Prisma.

La barrera consulta el modo otra vez inmediatamente antes del envío automático. Persiste un riesgo residual entre esa lectura y la llamada al proveedor; cerrarlo requiere la transición atómica y entrega durable de cortes posteriores. La prueba focal `communications.conversations-scope.test.ts` aprobó 10/10 sobre `barberia_manager_test` local, incluidos Meta y WAHA pausados, `take`, respuesta humana, `resolve`, `return-to-bot`, handoff y compatibilidad legacy. No se hicieron llamadas reales a WAHA ni Meta.

El **PR 6** queda implementado en el commit local `fix: make landing handoff transition atomic`. La transición de handoff de landing persiste en una sola transacción Prisma el thread en `HANDOFF_REQUESTED`, metadata `HANDED_OFF`, pausa y motivo, mensaje de confirmación saliente y notificaciones in-app. Reutiliza `createThreadMessage` con el cliente `tx` y el helper de notificaciones usa ese mismo cliente. No hay transporte WAHA/Meta, HTTP, push ni email dentro de la transacción; esos efectos permanecen fuera de este corte. Las pruebas de fallo de mensaje y de notificación prueban rollback completo y respuesta 500, sin presentar un handoff incompleto como exitoso.

El **PR 7** queda implementado localmente y pendiente de commit. Agrega la migración aditiva `20260909120000_add_booking_operations`, con `BookingOperation` acotada por `barberiaId`, origen y clave. Conserva fingerprint, resultado (`CONFIRMED`, `PENDING_APPROVAL` o `SLOT_UNAVAILABLE`) y referencia nullable al Turno. `confirmPublicAutoBooking` y `createPublicPendingBooking` reclaman la misma operación, bloquean la clave dentro de la transacción y revalidan la agenda bajo un bloqueo transaccional por profesional y día. Así un replay devuelve el mismo Turno, una reutilización con payload diferente falla explícitamente y dos operaciones diferentes que compiten por el mismo horario dejan una sola reserva. Landing conserva `requestId` y `holdId`; WAHA y Meta usan el id durable del inbound con el scope del canal. Las notificaciones, token y venta borrador permanecen en la misma transacción del Turno. Un fallo deja la operación `PROCESSING`, sin Turno ni efectos persistidos.

La focal `public.turno-only.test.ts` aprobó 10/10 sobre `barberia_manager_test`, con replay secuencial y concurrente, tenants separados, conflicto de payload, competencia por slot, automático, pendiente, WAHA, Meta y rollback inyectado. No se hicieron llamadas reales a proveedores. El siguiente corte seguro es PR 8: recuperación de webhooks; outbox y entrega durable siguen pendientes.

Base confirmada de este checkpoint: `main@beeb1d3` (2026-08-04).

Estado general: **CORTE DE SOLICITUDES PÚBLICAS A TURNOS CONFIRMADO EN MAIN — DESPLIEGUE PENDIENTE**

## Despliegue pendiente de producción

Producción quedó alineada con `main@486fe14` (2026-07-25). `main` está **50 commits por delante** e incluye dos migraciones destructivas **confirmadas pero no aplicadas**:

- `20260803120000_add_turno_public_booking_access_token`: borra los tokens de portal existentes y reenlaza `PublicBookingAccessToken` a `Turno`.
- `20260803130000_remove_public_booking_request`: borra el histórico de `PublicBookingRequest` y elimina la tabla y sus enums.

Ningún deploy de `main` es seguro sin backup, ventana y decisión explícita sobre descartar ese histórico. Ver también [Deploy de producción](../runbooks/deploy-produccion.md).

## Simplificación de reservas públicas

Confirmado en `main` (`1e77476` y `19524be`, 2026-08-03): la landing pública usa `POST /api/public/landing/by-slug/:slug/bookings` como contrato único para reservas de calendario. Las confirmaciones automáticas crean un `Turno` `CONFIRMADO` desde un `PublicBookingHold` técnico; las reservas que requieren aprobación crean directamente un `Turno` `PENDIENTE`, con `source: PUBLIC_LANDING`, cliente, Sucursal, profesional y servicios resueltos en la disponibilidad pública.

La landing web dejó de enviar el modo `CALENDAR_REQUEST` al endpoint de solicitudes. La navegación web ya no muestra ni registra la ruta `/app/solicitudes-publicas`; Owner y profesionales confirman o cancelan el turno pendiente desde Agenda mediante las transiciones existentes. Cada turno público pendiente emite una notificación transversal de acción requerida con entidad `Turno`, enlace a `/app/turnos?turnoId=...` y apertura del diálogo de Agenda; la campana, badges y demás áreas de notificación se conservan. Brisa (`LANDING_ASSISTANT`) también registra `publicTurnoId` y comunica una aprobación pendiente; conserva el texto de turno confirmado para reservas automáticas.

En la segunda fase, confirmada en `main`, se retiraron la página y pruebas web sin ruta de solicitudes públicas, junto con la relación `publicBookingRequest` que Agenda serializaba para mostrar un turno. Agenda usa ahora sólo el Cliente vinculado al `Turno`; Configuración, preferencias de notificaciones y Conversaciones dejaron de ofrecer enlaces a `/app/solicitudes-publicas`. Conversaciones conserva su función de comunicación y sólo ofrece el enlace a Agenda cuando existe un turno asociado.

El portal público opera exclusivamente sobre `Turno`. La migración `20260803120000_add_turno_public_booking_access_token` borra los tokens existentes, elimina la FK y columna `publicBookingRequestId`, y agrega `turnoId` obligatorio con FK e índice hacia `Turno`. Las reservas públicas nuevas, tanto automáticas como pendientes, emiten token con `turnoId`; el portal serializa, cancela y permite volver a reservar desde ese Turno. Un turno pendiente no se confirma desde portal porque la Agenda conserva esa acción. Las notificaciones de confirmación también emiten enlaces asociados al Turno. Los tokens emitidos antes de esta migración dejan de ser válidos.

En el corte posterior, confirmado en `main`, se retiraron las rutas legacy `/booking-requests` y `/public-booking-requests`, sus helpers de creación, aprobación y limpieza, y todo consumidor productivo de la entidad: asistente de landing y WhatsApp, conversaciones, inbox, métricas, dashboard, notificaciones y sesiones de WhatsApp. Las conversaciones generales permanecen disponibles sin reserva concreta; cuando existe una reserva, sólo se enlaza a `Turno`. `PublicBookingHold` se mantiene como bloqueo técnico temporal.

El schema Prisma ya no define `PublicBookingRequest`, `PublicBookingRequestStatus`, `PublicBookingWhatsappHandoffStatus`, relaciones inversas ni `WhatsAppBookingSession.createdPublicBookingRequestId`. La migración `20260803130000_remove_public_booking_request` elimina los datos históricos de la tabla, la columna de sesión y los tipos propios antes de retirar la tabla. Es una migración destructiva confirmada en `main` pero todavía no aplicada a ninguna base productiva.

La cobertura focal ya quedó reconstruida sin reintroducir compatibilidad: `public.turno-only.test.ts` cubre landing automática, landing con aprobación y Agenda, portal de cliente de sólo Turno con confirmación `409` y cancelación, Brisa general sin Turno y Brisa concreta con `publicTurnoId`, y WhatsApp general, creación, cancelación y reprogramación sobre `Turno`. La reprogramación crea el reemplazo y sólo entonces cancela el turno original. `landing-assistant-metrics.service.ts` resuelve los `publicTurnoId` de las conversaciones de Brisa y contabiliza únicamente Turnos `PUBLIC_LANDING`; el dashboard comprueba el conteo exacto de ese origen.

Validación registrada en `1e77476`: `npx prisma validate`, `npm run prisma:generate`, builds de shared/API/web, y `git diff --check` correctos. Las suites focales aprobaron: API pública 4/4, métricas 3/3, dashboard 2/2, landing web 38/38 y portal web 5/5. La búsqueda de identificadores de solicitudes públicas eliminadas no devolvió resultados en código activo. Confirmado en `main`; no hubo migración aplicada ni despliegue productivo.

## Preparación Android para Google Play

Confirmado en `main` (`9c9aef9`, `939cd8b`, `7a04b0d`): la configuración Expo versionada de mobile adopta el package Android `com.turnogestor.app`, `versionCode: 1` y el scheme `turnogestor`. El package `fashion.barberos.mobile` queda documentado como legado. `android/` continúa ignorado; se requiere `npx expo prebuild --clean --platform android` para regenerar localmente namespace, applicationId y paquetes Kotlin.

Se agregó el script `android:prod:aab` para `bundleRelease`, pero la firma release sigue bloqueada: el proyecto generado usa `debug.keystore` y no existe upload keystore ni configuración Play. No se deben publicar AAB/APK hasta configurar un upload key real desde secretos externos y activar Play App Signing. Validación y siguientes pasos en [Android Play Release](./mobile-android-play-release.md).

## Landing comercial por tema

Confirmado en `main` (serie de commits `778fdfb` a `2836c06`, 2026-07-31/08-01): la landing comercial quedó alineada en sus tres entradas: TurnoGestor, TurnoSalón y TurnoConsulta usan superficies claras alternadas, formularios claros, agenda con estados legibles y CTAs contrastados. TurnoGestor adopta una base neutra de blanco y gris frío `#F6F7F9` con acento secundario `#D7DEE8`; no se modificaron backend, Prisma, permisos, pagos, infraestructura ni el panel operativo.

La navegación comercial mantiene un wordmark único y geometría sticky estable. La validación registrada cubrió build compartido, build de landing, desktop, 390 px y 430 px para TurnoGestor, además de smoke de regresión en TurnoSalón y TurnoConsulta sin overflow. Estado: **CONFIRMADO EN MAIN**; la revisión visual humana de los hosts TurnoSalón/TurnoConsulta requiere dominios productivos. Detalle en [Línea 18](./lineas-de-trabajo/18-temas-marca-verticales.md).

El registro web ahora adelanta cada área con una muestra de especialidades por nombre, manteniendo la selección detallada en el paso siguiente. El catálogo productivo de Consulta contiene Salud, Salud mental, Legal y Rehabilitación; la vista reducida con sólo Kinesiología aparece cuando falla la carga del API y se usa el fallback local. Build web y smoke desktop/390 px con catálogo completo simulado correctos. Estado: **CONFIRMADO EN MAIN**; detalle en [Línea 18](./lineas-de-trabajo/18-temas-marca-verticales.md).

## Temas de marca verticales

Confirmado en `main` (serie de commits `778fdfb` a `2836c06` y `f75a1ea`/`a972718`): se incorporó el contrato `BrandTheme` para TurnoGestor, TurnoSalón y TurnoConsulta. Marca, tema mobile y landing usan una clasificación única; veterinaria resuelve TurnoConsulta en todos los consumidores. Mobile migró Login, Registro y chips al tema dinámico; web aplicó variables aisladas a Login, Registro, selector de especialidad y Onboarding; la landing comercial resuelve sus tokens por sitio y la landing pública recibe el mínimo perfil público para su fallback por vertical.

La configuración `landing.primaryColor` de cada cuenta sigue siendo prioritaria para sus CTAs. No se hizo reemplazo global de `ink/copper`: panel operativo, sidebar y Superadmin quedan fuera de esta tanda. Las acciones primarias verificadas cumplen contraste: TurnoGestor 12.19:1, TurnoSalón 8.01:1 y TurnoConsulta 5.29:1; Consulta usa `primarySoft` para énfasis sobre fondos petróleo.

Validación registrada: resolver 10/10, build UI foundation, typecheck mobile, builds API/web/landing y prueba focal de landing pública 40/40 correctos; Playwright local comprobó desktop TurnoGestor, 430 px TurnoSalón, 390 px TurnoConsulta y Login web 390 px sin overflow horizontal. Detalle en [Línea 18](./lineas-de-trabajo/18-temas-marca-verticales.md).

La decisión de contrato transversal y el límite de alcance quedó aceptada en [ADR-006](./decisiones/ADR-006-temas-verticales-y-branding-de-cuenta.md). La suite API pública aprobó 76/77, incluido el nuevo contrato de `productProfile`; queda un fallo no relacionado en disponibilidad multi-Sucursal (`409` donde el escenario esperaba `201`).

## Assets de marca TurnoGestor

Confirmado en `main`: se incorporaron assets runtime PNG de TurnoGestor, TurnoSalón y TurnoConsulta en los `public/` de web/landing y los assets de Expo mobile. `resolveBrandForProductProfile` centraliza el fallback de marca madre, belleza y consulta; la landing comercial resuelve por sitio público. Login, splash e icono instalado usan TurnoGestor; el registro mobile y el onboarding web muestran la vertical una vez conocida la especialidad.

Validación registrada: resolver compartido 9/9, builds shared/web/landing, typecheck mobile y APK release correctos. Playwright verificó landing general y login web en desktop, 390 y 430 px sin overflow. La validación visual de hosts TurnoSalón/TurnoConsulta requiere hosts de producción o equivalentes locales, y la de Android requiere un emulador/dispositivo conectado. La landing pública no recibe `productProfile` en su contrato frontend, por lo que su fallback dinámico por vertical queda pendiente de una línea autorizada de API. Detalle en [Línea 17](./lineas-de-trabajo/17-brand-assets-turnogestor.md).

## Continuidad web de especialidad entre landing, registro y onboarding

Sobre `main@a02d4d2`, publicado en `origin/main`, se corrigió la continuidad web entre la landing comercial, el registro público y el onboarding. La landing comercial ahora preserva `specialty` también cuando la intención viene sólo desde `/especialidades/:slug`; el registro web separa la decisión de producto en `/register/specialty` y deja la cuenta en `/register`; el submit persiste el `specialtySlug` realmente seleccionado junto con el `site` comercial de origen.

El onboarding web se reordenó para seguir la secuencia negocio y Sucursal, preset inicial por especialidad, primer profesional más revisión de servicios o prestaciones y cierre operativo. La página reutiliza `account.productProfile.terminology` para evitar copy barber-céntrica en perfiles de consulta, salud o legales, y mantiene navegación hacia atrás desde cada paso posterior al inicial.

Validación local ejecutada: pruebas focales web de registro y paso de especialidad 11/11; builds de web y landing correctos. El recorte de la suite de landing conserva dos fallos preexistentes de contenido legal histórico. El 2026-07-28 se verificaron las landings públicas: ambas generan correctamente `https://app.turnogestor.com/register/specialty` con `site=consulta` o `site=salon`, pero la app productiva redirige esas URLs a `/login` y mantiene el wizard de registro anterior. No se crearon cuentas de prueba porque no habrían ejercitado la decisión explícita exigida.

Estado: **PUBLICADO, PENDIENTE DE DESPLIEGUE Y SMOKE PRODUCTIVO**. El siguiente paso es desplegar `main@a02d4d2` mediante el checkout productivo y ejecutar el smoke de alta en TurnoConsulta y TurnoSalón antes de crear las cuentas de prueba. Detalle en [Línea 03](./lineas-de-trabajo/03-especialidad-configuracion-cuenta.md).

## Mobile Onboarding A y B

Mobile Onboarding A está confirmado en `main` (`283732d`, 2026-07-29). Login incorpora Crear cuenta y un wizard de tres pasos para especialidad, datos personales y negocio. Reutiliza `GET /public/specialty-areas`, `POST /auth/register` y `POST /barberias`; no modifica backend, Prisma ni migraciones.

El bootstrap persiste una sesión recuperable, respeta `accessDecision`, crea Barbería, Sucursal Principal y membresía OWNER, renueva el token y consulta `/auth/me`. Un session gate impide montar Home sin contexto operativo y deriva cuentas incompletas o bloqueadas a rutas dedicadas. Owner con `allSucursales=true` continúa admitido como contexto consolidado válido.

Validación local: typecheck mobile correcto; pruebas focales 10/10; Barbería completa en 390 px; Kinesiología en 430 px con interrupción controlada, recuperación y terminología Pacientes/consultas sin Nueva venta; sin overflow horizontal. Las dos fixtures se eliminaron y la verificación final dio cuenta 0, usuario 0 y Barberías 0. API y PostgreSQL fueron locales; producción no fue mutada.

Mobile Onboarding B agrega una ruta post-bootstrap de servicios o prestaciones sugeridas. Reutiliza el catálogo compartido como preview y `POST /servicios/presets/aplicar` con confirmación explícita. Se muestra sólo para la cuenta creada por el registro mobile actual mediante un marcador local por `accountId`; aplicar, omitir o login normal lo eliminan. El endpoint conserva comportamiento aditivo e idempotente y la pantalla mantiene reintento u omisión ante error.

Validación B: typecheck mobile correcto; suite focal 18/18; Barbería en 390 px con seis servicios y segundo intento `existing: 6`; Kinesiología en 430 px con Consulta inicial y Control, sin copy de Barbería; omisión con cero servicios; falla controlada con sesión preservada y reintento exitoso. Cleanup final: cuentas, usuarios, Barberías, servicios y aplicaciones en cero. Producción no fue mutada.

Estado: **CONFIRMADO EN MAIN** (`65fc855`). El siguiente paso es Mobile V1 QA final en teléfono físico. Detalle en [Línea 16](./lineas-de-trabajo/16-onboarding-mobile-minimo.md).

## Tandas Mobile Home A y B

Home A está confirmada en `main` (`75277d0`, 2026-07-28). Inicio queda enfocado en la operación diaria y `Resumen` pasa a ser un cuarto tab estable. Home conserva contexto, síntesis compacta del día, acciones rápidas, hasta tres próximas atenciones y alertas sólo cuando existen; las métricas de actividad, ventas o cobros, caja y stock se muestran en una pantalla compacta y se filtran por permisos de dominio.

Mobile reutiliza `GET /api/dashboard` mediante un adaptador tipado. La actividad del día usa los turnos Argentina-locales de Home para evitar el desfase de fecha del servidor; no se modificaron backend, Prisma ni migraciones.

Validación local: typecheck mobile correcto, pruebas focales 8/8, Samsung S24 con perfil salón Owner y smoke Kinesiología Owner local en 390/430 px. Inicio y Resumen no presentan overflow horizontal; el perfil consulta usa `Consultas`, `Solicitudes de consulta` y `Cobros`, y no ofrece `Nueva venta`. La fixture fue eliminada con cuenta, usuario y Barberías en cero. No se crearon datos operativos ni se mutó producción.

Home B está confirmada en `main` (`da587e8`, 2026-07-28). Rediseña las acciones en un grid de dos columnas con familias suaves, jerarquía primaria/secundaria e iconos más visibles. ProductProfile mantiene la recomendación de Agenda/Venta; Home agrega sólo destinos mobile reales y autorizados: alta, Clientes/Pacientes y Resumen. Barbero/Profesional queda limitado a agenda y próxima atención; Cajero prioriza venta/cobro y Caja; Stock accede a Resumen filtrado. No se muestra Servicios/Prestaciones porque no existe ruta mobile.

Validación Home B: typecheck mobile correcto; pruebas focales combinadas 12/12; Samsung S24 Owner salón en 390/430 dp; Kinesiología Owner local en 390/430 px sin Nueva venta, Prestaciones placeholder ni overflow. Agenda, alta guiada, Pacientes y Resumen abrieron sus rutas reales. La fixture fue eliminada con cuenta, usuario y Barberías en cero y la densidad del S24 volvió a 640.

Estado: **CONFIRMADO EN MAIN**. Detalle en [Línea 15](./lineas-de-trabajo/15-home-resumen-mobile.md).

## ProductProfile vertical completo en mobile

Confirmado en `main` (`75804b5`/`81bcee0`, 2026-07-28): `ResolvedProductProfile` agrega venta/cobro, caja, solicitudes de reserva, etiqueta de agenda y labels/subtitles de acciones rápidas. Se preservan los IDs de `navigation.quickActions`; las pantallas mobile consumen copy resuelto y no infieren reglas desde área o especialidad.

La adopción abarca navegación, Home, Agenda, alta/reprogramación, detalle, Clientes, cobro desde agenda y Venta rápida. General/salón/barbería mantienen Agenda y venta rápida; salud, legal y veterinaria mantienen sólo Agenda. Los permisos siguen siendo la autorización efectiva.

Validación registrada: shared, API y api-client compilan; typecheck mobile correcto; pruebas focales 12/12; `git diff --check` correcto. El APK debug ARM64 se instaló y recorrió autenticado en Samsung S24 con perfil salón: Home, Agenda, Clientes y labels/subtitles de acciones rápidas correctos. Una cuenta temporal Kinesiología se validó contra API y PostgreSQL locales en 390/430 px: Home, Agenda y Pacientes sin overflow, con `Consultas`, `Solicitudes de consulta`, `Crear consulta` y `Ver consultas del día`. El cleanup dejó cuenta, usuario y Barberías temporales en cero. No se crearon turnos, ventas ni cobros y producción no fue mutada.

Estado: **CONFIRMADO EN MAIN**. Otros perfiles quedan cubiertos por pruebas focales y pueden sumarse a QA visual posterior sin bloquear este contrato.

## Corrección de teclado mobile

Confirmado en `main` (`5e29141`, 2026-07-28): se incorporó un patrón reusable para formularios con teclado. Expo declara `softwareKeyboardLayoutMode: "resize"`; `BFScreen` usa `BFKeyboardAwareScrollView`; `BFBottomSheet` reduce su altura dentro del modal y mantiene scroll interno. Se aplicó a Venta rápida, Login, Clientes, alta/reprogramación y cobro de turnos sin cambiar lógica de negocio ni contratos.

Validación: `npm run typecheck:mobile` correcto, APK release construido e instalado en Samsung S24, inputs de búsqueda/cliente/monto/referencia visibles sobre el teclado, botones accesibles por scroll, layout restaurado al cerrar, 390/430 dp sin bounds horizontales fuera del viewport y sin crash fatal. No se creó cliente, venta o cobro. No se modificaron backend, Prisma, pagos, Mercado Pago, Rebill, WhatsApp, Meta, Docker/Nginx o landing.

Estado: **CONFIRMADO EN MAIN** (`5e29141`).

## Presets TurnoSalón y simplificación correctiva

`main@a82cbbd`, confirmado en `main`, integra el catálogo TurnoSalón y su onboarding. Agrega categorías al contrato de servicios sugeridos y presets para barbería, peluquería, manicuría y uñas, pedicuría, pestañas y cejas, depilación con cera, estética y cosmetología.

La simplificación a un único preset vigente por especialidad está confirmada en `main` (`7b07e9a`).

La ampliación no modifica Prisma, especialidades, landing ni onboarding. `Specialty` continúa representando la especialidad o subespecialidad comercial y `Servicio.categoria` el agrupador operativo del preset. Los servicios se crean con precio `0`; la cuenta debe configurarlo.

Los presets son ayudas iniciales de onboarding, no un sistema de catálogo versionado, publicable o retroactivo. `version: 1` continúa como metadato técnico estable por compatibilidad; no hay selección por versión más alta ni actualización automática de cuentas existentes.

Validación local ejecutada: shared 7/7, API 5/5 y builds focales shared/API correctos. No se ejecutaron seeds ni operaciones contra producción.

Tanda 3B agrega el quinto paso del onboarding web. Presenta la especialidad detectada y los servicios agrupados por categoría, aclara que no tienen precio configurado y permite aplicarlos o continuar sin hacerlo. La aplicación usa confirmación literal contra el endpoint existente y muestra creados, existentes y omitidos; no se agregó un GET ni una aplicación automática.

Validación de 3B: tests focales web 6/6, build web correcto y smoke aislado con API interceptada en desktop y 390 x 844. La aplicación y el feedback funcionan sin overflow horizontal y una recarga conserva el paso 4. No se crearon cuentas ni datos operativos durante el smoke.

### Tanda 3C — Superadmin de presets

Confirmado en `main` (`31b0569`): se agregó una vista Superadmin sólo lectura en `/app/sistema/configuraciones/presets-servicios` y `GET /api/system/service-presets`. Permite observar el preset efectivo por especialidad, categorías, servicios, duración y precio inicial, sin aplicar ni modificar datos.

La edición no se implementó: el catálogo vive en código y no existe persistencia adecuada para sus definiciones. Habilitar agregar, editar, eliminar y guardar requiere una migración autorizada en una Tanda 3D. No se reutilizan campos de landing, `Specialty` ni settings tenant para evitar mezclar responsabilidades.

Validación: API 2/2, web 1/1, builds API/web correctos y smoke aislado desktop/390 x 844 sin overflow horizontal de página.

## Base confirmada

- `main@c455722`, confirmado en `origin/main` después del cierre documental de la Línea 11.
- PR #17 de presets fusionado por squash.
- Línea visual publicada e integrada mediante PR #18.
- Reconciliación del baseline publicada e integrada mediante PR #20.
- Alta y reprogramación guiada mobile publicadas e integradas mediante PR #23.
- Producción alineada con `main@486fe14` y 59/59 migraciones.
- No se usaron ramas históricas como evidencia del estado de `main`.

## Producto e infraestructura absorbidos por `main`

- TurnoGestor, TurnoSalón y TurnoConsulta son entradas comerciales de una plataforma única.
- `barberiaId` sigue siendo la frontera operativa; no existe renombrado destructivo.
- `Cuenta.primarySpecialtyId`, atribución comercial y `ResolvedProductProfile` están integrados.
- terminología y módulos recomendados viven en el perfil, sin reemplazar permisos.
- `packages/ui-foundation` comparte tokens, temas, nombres semánticos de iconos y contratos sin JSX.
- el catálogo de presets es aditivo e idempotente; la simplificación local usa un único preset vigente por especialidad.
- PR #17 persiste procedencia y aplica presets de forma explícita, aditiva, transaccional e idempotente.
- infraestructura, migración en imagen, smoke público y TLS webroot continúan documentados como completados.
- procedencia de presets y reconciliación histórica ya están aplicadas en producción.

## Línea 08 completada

Integración: `main@33238cd`.

La operación `POST /api/servicios/presets/aplicar`:

- exige confirmación literal;
- conserva servicios existentes;
- registra preset, versión, cuenta, Sucursal, usuario y fecha;
- identifica servicios creados;
- distingue `CREATED`, `EXISTING` y `SKIPPED`;
- crea sólo faltantes;
- reintenta sin duplicar;
- preserva datos al cambiar de especialidad.

Validación focal:

- shared 4/4;
- API 4/4 para primer intento, reintento, parcial y cambio de especialidad;
- build shared/API y Prisma generate correctos.

El smoke posterior encontró drift histórico en el baseline de migraciones: una base vacía puede quedar 58/58 en `migrate status` y aun no contener columnas anteriores como `Cuenta.canBeRestored`. La migración nueva de presets sí se aplicó. La base QA temporal se alineó con `prisma db push` para continuar; corregir el baseline queda como línea técnica separada.

## Línea 09 completada

Objetivo: continuar la biblioteca visual mediante Agenda del día y Detalle del turno, sin mezclar onboarding, pagos, permisos nuevos ni capacidades clínicas.

Incorporado en la rama:

- `BFThemeProvider` para los tres temas;
- catálogo ampliado de iconos semánticos;
- contratos de badge, estado, contexto, tarjeta y jerarquía de acciones;
- entrada directa a Home;
- “Todas las sucursales” para Owner multi-sucursal sin selección previa;
- contexto y campanita en encabezado;
- bottom navigation persistente;
- Agenda agrupada con tarjetas compactas;
- Detalle con resumen primero y progressive disclosure;
- barra de acciones, BottomSheet, confirmación y éxito;
- carga, vacío y error;
- Sucursal real en tarjetas de vista consolidada.

Consumidores:

- Home: encabezado, contexto, notificaciones, rail y bottom navigation;
- Agenda: encabezado, rail, tarjeta, estados y agrupación;
- Detalle: resumen, disclosure, barra, acciones secundarias y confirmación.

Web no comparte JSX y todavía no implementa equivalentes sin un consumidor real.

## Validación ejecutada

- UI foundation: 6/6;
- build API: correcto;
- typecheck mobile: correcto;
- build e instalación APK debug desde terminal: correctos;
- Android emulado mediante `emulator-5554`;
- 360, 390 y 430 dp;
- texto largo;
- Agenda vacía, pocos turnos y 13 turnos;
- error de API, reintento, confirmación y éxito;
- temas TurnoGestor, TurnoSalón y TurnoConsulta;
- Owner con una y múltiples sucursales;
- rol `STOCK` sin Agenda ni acción rápida.

El dispositivo listado por `adb` es un emulador. El único bloqueo de QA físico es conectar un teléfono y aceptar su clave RSA.

## Pendiente real

1. Completar QA y publicar Clientes mobile en una línea independiente.
2. Repetir el smoke en un teléfono Android físico.
3. Mantener el onboarding de presets separado hasta diseñar su consumidor.

## Línea 11 completada

Integración: PR #23 mediante squash merge `3200ff7`.

La línea incorpora:

- alta en cinco pasos desde Agenda;
- reprogramación en dos pasos desde Detalle;
- cliente existente, servicio compatible y profesional compatible;
- disponibilidad de los próximos siete días descontando ocupaciones reales;
- contratos compartidos de pasos y opciones, con JSX específico de React Native;
- confirmación y éxito sin pagos, caja, permisos nuevos ni onboarding.

El QA Android emulado creó un turno y lo reprogramó contra API y PostgreSQL temporales. Detectó que una duración nominal de 40 minutos producía un fin fuera de la grilla; el cálculo ahora reserva 45 minutos, lo informa y queda cubierto por prueba.

Validación: UI foundation 7/7, slots 4/4, solapamientos API 9/9, typecheck mobile, build completo, APK debug, 360/390/430 dp, tres temas, una/múltiples sucursales y rol restringido. El QA en teléfono físico continúa como único bloqueo del recorrido físico, no de la integración.

## Línea 10 completada

Integración: PR #20 mediante squash merge `70b7f5b`.

La auditoría comprobó que 58/58 migraciones no equivalían al schema actual. La migración de reconciliación agrega los objetos históricos faltantes de forma tolerante a instalaciones ya alineadas y normaliza constraints, defaults e índices.

Validación actual:

- base vacía: 59/59;
- diff Prisma: cero;
- seed dev y demo: 9/9 escenarios cada uno;
- esquema previamente alineado y con datos: migración correcta;
- conteos preservados: 9 cuentas, 27 usuarios y 37 turnos.

Prisma, shared, API, UI foundation, web y landing compilan correctamente; la prueba focal del catálogo de planes pasa 2/2.

La línea también corrige el orden de seed para poblar `PlanCatalog` antes de crear cuentas sujetas a su foreign key.

Producción quedó en `main@486fe14` con:

- backup previo válido;
- 59/59 migraciones y cero fallidas;
- 6 cuentas, 9 usuarios y 5 turnos preservados;
- API healthy;
- `nginx -t` correcto en gateway, web y landing;
- smoke público 14/14;
- TLS válido y renovación automática activa.

El único diff remanente es la tabla histórica `_backup_WhatsAppChannel_20260702`; se preservó deliberadamente y no afecta el schema funcional.

## Línea 12 en validación

La rama `agent/mobile-clients-slice`, basada en `main@c455722`, incorpora:

- navegación inferior Clientes/Pacientes según terminología y permiso;
- lista y búsqueda compacta;
- detalle primero en lectura;
- edición separada de contacto, preferencias y observaciones;
- mutaciones sólo con Sucursal concreta;
- contrato compartido de disclosure y renderizado React Native específico;
- persistencia de canal y consentimientos en el PUT existente.

Validación actual: UI foundation 8/8, Clientes API 3/3 sobre base temporal con 59 migraciones, typecheck mobile y build completo. Android emulado cubrió lista, búsqueda vacía, detalle, guardado, contexto consolidado/concreto, 360/390/430 dp, tres temas y rol `STOCK`. Sólo falta teléfono físico y publicación.

## Próximo slice

Clientes mobile quedó confirmado en `main` (`34d9c60`, 2026-07-26): búsqueda/lista compacta, detalle en lectura, edición progresiva y acciones frecuentes sin formularios largos. Queda pendiente el QA en teléfono físico.

Próxima línea propuesta: historial operativo y acciones contextuales de Cliente.

## Línea 13 propuesta

Se documentó el rediseño conceptual de Venta rápida mobile como ticket de mostrador en `lineas-de-trabajo/13-venta-rapida-mobile-ticket.md`.

La propuesta reemplaza el formulario largo por:

- total y estado del ticket primero;
- checklist editable de cliente, servicio, profesional, pago, monto y referencia condicional;
- selectores bajo demanda mediante BottomSheet;
- alta rápida de cliente fuera del scroll principal;
- footer fijo con próxima acción o `Cobrar`;
- estado concentrado en un futuro `useQuickSaleDraft` sin duplicar reglas del backend.

Estado: **CONFIRMADO EN MAIN** (`dda6b4a`, 2026-07-26). El ticket, los slots, los BottomSheets y `useQuickSaleDraft` están en `main`. Falta el recorrido autenticado de Venta rápida en teléfono físico. No se modificaron API, Prisma, pagos, Mercado Pago, Rebill, WhatsApp, Meta o infraestructura.

## Línea 14 confirmada

Confirmado en `main` (`dda6b4a`, 2026-07-26): el rail de fechas de Agenda mobile con siete días, dos renglones por opción y cantidad real de turnos. Android validó `0 t` para el día actual y `2 t` para el siguiente; al seleccionarlo actualizó encabezado y mostró los dos turnos reales. El componente es genérico para que un futuro consumidor de cliente muestre disponibilidad (`disp.`) en vez de ocupación interna. La línea no agrega API, Prisma, permisos ni calendario mensual.

## Decisiones vigentes

- una base funcional y una API para todas las verticales;
- contratos semánticos compartidos y renderizado específico por plataforma;
- migración visual incremental mediante consumidores reales;
- perfil como recomendación, permiso como autorización;
- presets opt-in, aditivos e idempotentes;
- entrada directa y contexto mobile en encabezado;
- navegación inferior estable en el flujo operativo;
- componentes BF como adaptadores durante la transición;
- sin renombrado destructivo de identificadores legacy.

El estado confirmado del canal WhatsApp y la decisión pendiente Meta/WAHA están documentados en [Línea 19 — Canal WhatsApp y provider](./lineas-de-trabajo/19-canal-whatsapp-y-provider.md).

El backlog y el diagrama actualizado están en [06-plan-de-ejecucion-pendiente.md](./06-plan-de-ejecucion-pendiente.md).


## PR 8 — Piloto WAHA de recuperación implementado localmente

La migración `20260909130000_add_waha_webhook_recovery_and_outbound_delivery` agrega leases de 60 segundos, backoff acotado y estados persistentes para webhooks (`RECEIVED`, `PROCESSING`, `PROCESSED`, `FAILED`), entregas (`PENDING`, `SENDING`, `SENT`, `FAILED`, `UNKNOWN`) y `BookingOperation`. El endpoint WAHA sólo autentica, persiste y entrega el evento a `claimAndProcessWebhookEvent`; el scheduler selecciona candidatos y usa la misma reclamación CAS. El dueño del lease es el único que puede finalizar, y un fallo queda recuperable. El dominio procesa desde el payload durable; `PROCESSED` requiere que los efectos y la entrega durable existan.

`UNKNOWN` no se reintenta automáticamente. Los eventos `message.any` y `message.ack` sólo van al reconciliador: un `fromMe=true` nunca entra al asistente. La reconciliación requiere una única coincidencia por sesión, destinatario, contenido y ventana temporal; las acciones tenant-scoped `mark-sent`, `retry` y `discard` registran auditoría y compiten mediante transición condicionada. La entrega WAHA se persiste antes del transporte.

`WAHA_API_KEY` autentica sólo las llamadas salientes de TurnoGestor a WAHA. Si se configura `WHATSAPP_HOOK_HMAC_KEY`, `X-Webhook-Hmac` válido sobre el cuerpo raw es obligatorio; no existe fallback. Sin HMAC, `X-Api-Key` conserva temporalmente compatibilidad. `POST /api/sendText` no admite una idempotency key controlada por TurnoGestor. El cliente actual no implementa consulta de mensajes; su disponibilidad depende del engine y configuración.

Validación local sobre `barberia_manager_test`: `communications.waha-webhook.test.ts` y `communication-webhook-recovery.test.ts` aprobaron 10/10, incluida firma HMAC, no fallback, `fromMe`, CAS concurrente y retry de `FAILED`; `public.turno-only.test.ts` aprobó 10/10, incluido replay, carrera y rollback de reservas. Pendiente de piloto: configurar `WHATSAPP_HOOK_HMAC_KEY` antes de exigir HMAC en producción y observar reconciliaciones reales; Meta queda fuera de este corte.

## PR 9 — Ciclo autoritativo de cancelación y reprogramación

Implementado localmente: `booking-lifecycle.service` centraliza cancelación y reprogramación con `BookingOperation`, fingerprint, lease, advisory locks y resultado persistido. La reprogramación actualiza el mismo `Turno`; no crea un reemplazo. Cancelación y reprogramación validan tenant, identidad cuando corresponde, estados finales, referencias y disponibilidad, y guardan auditoría junto con el cambio transaccional. El portal y el asistente WhatsApp `ACCOUNT` usan el caso de uso; WAHA y Meta llegan al mismo adaptador ACCOUNT.

La migración `20260910120000_add_booking_operation_result_code` conserva el resultado semántico (`CANCELLED`, `ALREADY_CANCELLED`, `NOT_FOUND`, `NOT_ALLOWED`, `RESCHEDULED_CONFIRMED`, `RESCHEDULED_PENDING_APPROVAL` o `SLOT_UNAVAILABLE`) para replay. Los textos del asistente distinguen confirmación de solicitud pendiente. Quedan fuera las entregas transaccionales multicanal del siguiente corte.

## PR 10 — Notificaciones transaccionales por proveedor

Implementado localmente el orquestador de intención durable `AppointmentNotificationIntent`. La clave combina Turno, evento, transición, destinatario y conexión; el scheduler reclama con lease y reintenta sólo efectos elegibles. Las entregas se resuelven únicamente contra un canal WhatsApp `ACCOUNT` del tenant: WAHA reutiliza la entrega durable existente y Meta usa texto dentro de una ventana inbound reciente; fuera de ella queda `BLOCKED` con `META_TEMPLATE_REQUIRED_NOT_CONFIGURED` hasta configurar un template aprobado. No existe fallback a `PLATFORM` ni entre providers.

Los eventos cubiertos son confirmación, pendiente, cancelación, reprogramación confirmada o pendiente y recordatorio. Las notificaciones no invocan el asistente ni modifican su estado. Los status Meta actualizan el mensaje asociado sin borrar texto o payload y no retroceden `sent → delivered → read`.
