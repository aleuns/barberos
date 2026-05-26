# Política de solapamiento de turnos

## Alcance actual

La política de solapamiento aplica en dos flujos distintos:

- Turnos internos creados o editados desde la agenda administrativa.
- Reservas públicas cuando una solicitud pendiente se aprueba y se transforma en turno.

La configuración se guarda por barbería en `BarberiaSettings.appointmentOverlapPolicy`.

## Dónde se configura

En la aplicación interna:

- `Configuración > Turnos y agenda > Política de agenda interna`

Opciones disponibles:

- `BLOCK`: no permite guardar turnos superpuestos.
- `WARN`: muestra conflicto y permite confirmar nuevamente para guardar igual.
- `ALLOW`: guarda turnos superpuestos sin confirmación extra.

Valor por defecto:

- `BLOCK`

## Roles que pueden cambiarla

No es una configuración exclusiva del Owner.

Pueden cambiarla los roles que tengan permiso `settings`:

- `OWNER`
- `ADMIN`

No pueden cambiarla desde la UI ni desde la API protegida por `settings`:

- `BARBERO`
- `CAJERO`
- `STOCK`

Adicionalmente, si la sesión está en modo `SECURITY_ONLY`, la pantalla de configuración no expone esta sección operativa.

## Comportamiento funcional exacto

### 1. Turnos internos

Cuando se crea o edita un turno, el sistema busca conflictos para el mismo `barberiaId`, `barberoId` y día. No considera conflictos con turnos `CANCELADO` ni `NO_ASISTIO`.

Regla de superposición:

- hay conflicto si el inicio del nuevo turno es menor que el fin del existente y el fin del nuevo turno es mayor que el inicio del existente.
- si un turno empieza exactamente cuando termina el otro, no se considera solapado.

Respuesta por política:

- `BLOCK`: responde `409` y no permite guardar.
- `WARN`: responde `409` con detalle de conflictos y `canForce=true`; si el cliente vuelve a enviar `forceOverlap=true`, guarda.
- `ALLOW`: guarda directamente.

### 2. Reservas públicas

Al aprobar una solicitud pública pendiente, la política efectiva es siempre bloqueante aunque la barbería tenga `WARN` o `ALLOW` para la agenda interna.

Integridad horaria:

- la hora elegida en la landing pública debe conservarse exactamente como horario de pared de la barbería.
- no se debe convertir el slot seleccionado con `toISOString()` antes de enviarlo o persistirlo.
- si una persona elige `09:15`, la solicitud, el formulario interno, la agenda y la disponibilidad pública deben seguir mostrando y evaluando `09:15`.
- las comparaciones de disponibilidad pública, holds y solicitudes pendientes deben usar el mismo criterio horario para evitar corrimientos de `+/-` horas por timezone del navegador.

Respuesta funcional:

- si no hay conflicto, la solicitud se aprueba y se crea el turno.
- si hay conflicto, responde `409`, la solicitud queda `PENDING` y no se crea un nuevo turno.
- `forceOverlap` no habilita excepciones en este flujo.
- el mensaje operativo debe explicar que las reservas públicas no permiten sobreturnos y que el sobreturno intencional solo se resuelve desde la agenda interna.

## Restricciones de rol en reservas públicas

La aprobación de reservas públicas no usa `settings`; usa permiso `appointments`.

Entonces:

- `OWNER`, `ADMIN`, `BARBERO` y `CAJERO` pueden acceder al módulo de solicitudes públicas si tienen contexto operativo válido.
- `BARBERO` tiene una restricción adicional: solo puede ver y operar solicitudes de su propio `barberoId`.
- `STOCK` no puede acceder porque no tiene permiso `appointments`.

## Cómo cargar un sobreturno desde la agenda

Desde la vista `Turnos por barbero`:

1. En la columna del barbero, arrastrá sobre el rango horario que querés reservar aunque ya exista otro turno en ese bloque.
2. Se abre `Crear turno desde la agenda` con ese horario precargado.
3. Completá cliente, servicio y demás datos.
4. Presioná `Guardar`.

Resultado esperado según la política:

- `ALLOW`: se guarda enseguida.
- `WARN`: aparece una advertencia con los turnos en conflicto y el botón `Guardar igual`.
- `BLOCK`: muestra error y no ofrece forzado; primero hay que cambiar la política en Configuración.

Esto aplica solo a agenda interna. En reservas públicas no existe `Aprobar igual`.

Importante:

- el sobreturno no se crea haciendo clic sobre la tarjeta existente del turno; ese gesto abre edición del turno actual.
- para crear uno paralelo hay que arrastrar una nueva selección en la grilla horaria del mismo barbero.