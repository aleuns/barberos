# Política de solapamiento de turnos

## Idea central

Hay dos reglas distintas que conviene no mezclar:

- La agenda interna usa `appointmentOverlapPolicy`.
- Las reservas públicas usan `bookingMode` y, en modo público, evalúan disponibilidad con sus propias reglas de flujo.

En la práctica, eso da dos planos de comportamiento:

- Privado: `BLOCK`, `WARN`, `ALLOW`.
- Público: `WHATSAPP`, `CALENDAR_REQUEST`, `CALENDAR_AUTO`.

## Dónde se configura

### Agenda interna

En `Configuración > Turnos y agenda`:

- `appointmentOverlapPolicy = BLOCK`
- `appointmentOverlapPolicy = WARN`
- `appointmentOverlapPolicy = ALLOW`

### Reservas públicas

En `Configuración > Reservas públicas`:

- `bookingMode = WHATSAPP`
- `bookingMode = CALENDAR_REQUEST`
- `bookingMode = CALENDAR_AUTO`

Variables relacionadas:

- `publicBookingHoldMinutes`
- `publicBookingDefaultAppointmentStatus`
- `publicBookingBranchMode`
- `defaultSucursalId`
- `publicBookingAllowChooseBranch`
- `publicBookingAllowChooseBarber`
- `publicBookingAllowAnyBarber`

## Qué hace cada modo público

### WHATSAPP

No crea turno ni solicitud operativa automática.

- Deriva el contacto a WhatsApp.
- No interviene la política de solapamiento privada.
- No consume el estado de turnos.

### CALENDAR_REQUEST

Crea una solicitud pública pendiente y luego alguien la aprueba desde el panel.

- Si no hay conflicto, aprueba y crea el turno.
- Si hay conflicto y la política privada es `BLOCK`, rechaza.
- Si hay conflicto y la política privada es `WARN`, muestra conflicto y permite `forceOverlap=true`.
- Si hay conflicto y la política privada es `ALLOW`, aprueba directo.

### CALENDAR_AUTO

Reserva pública con confirmación automática.

- El público solo puede elegir huecos vacíos al momento de consultar disponibilidad.
- La reserva temporal (`hold`) usa `publicBookingHoldMinutes`.
- No cambia la política privada de sobreturno.
- El canal público no ofrece un horario ocupado, pero eso no impide que la agenda interna tenga su propia política `WARN` o `ALLOW`.

## Matriz de 9 casos

### Lectura correcta de la matriz

- La columna pública indica cómo entra el cliente.
- La fila privada indica cómo se comporta la agenda interna cuando un Owner o barbero crea o edita un turno directamente.
- `CALENDAR_REQUEST` sí quedó alineado con la política privada.
- `CALENDAR_AUTO` no modifica la política privada; solo ofrece disponibilidad pública limpia.

| Política privada | WHATSAPP | CALENDAR_REQUEST | CALENDAR_AUTO |
|---|---|---|---|
| `BLOCK` | No crea turno; no aplica solape | Rechaza si hay conflicto | Solo ofrece huecos vacíos; no deja reservar ocupado |
| `WARN` | No crea turno; no aplica solape | Rechaza sin `forceOverlap`; con `forceOverlap=true` aprueba | Solo ofrece huecos vacíos; la agenda interna sigue pudiendo forzar solapes |
| `ALLOW` | No crea turno; no aplica solape | Aprueba aunque exista conflicto | Solo ofrece huecos vacíos; la agenda interna sigue pudiendo solapar |

## Compatibilidad real entre modos

### Compatibles

- `CALENDAR_REQUEST` + `BLOCK`
- `CALENDAR_REQUEST` + `WARN`
- `CALENDAR_REQUEST` + `ALLOW`
- `CALENDAR_AUTO` + cualquier política privada, porque el público solo elige disponibilidad y el privado sigue mandando para agenda interna.
- `WHATSAPP` + cualquier política privada, porque no genera turno operativo automático.

### Incompatibilidad que ya no debe existir

Antes, `CALENDAR_REQUEST` se comportaba como `BLOCK` fijo al aprobar.
Eso rompía la expectativa cuando la barbería estaba en `WARN` o `ALLOW`.

Ahora el flujo correcto es:

- `BLOCK`: no permite aprobar el conflicto.
- `WARN`: permite aprobar sólo con confirmación explícita (`forceOverlap=true`).
- `ALLOW`: aprueba directo.

## Reglas exactas por flujo

### Turnos internos

Se validan por `appointmentOverlapPolicy`.

- `BLOCK`: responde `409`.
- `WARN`: responde `409` con conflictos y `canForce=true`.
- `ALLOW`: guarda sin bloquear.

### Aprobación de reservas públicas

Se valida con la misma `appointmentOverlapPolicy`.

- `BLOCK`: responde `409`.
- `WARN`: responde `409` con conflictos y `canForce=true`; si llega `forceOverlap=true`, aprueba.
- `ALLOW`: aprueba directo.

## Resumen operativo

- Si querés sobreturnos internos, usá `WARN` o `ALLOW` en la agenda interna.
- Si querés que la landing pública no ofrezca huecos ocupados, eso lo resuelve `CALENDAR_AUTO`.
- Si querés que una solicitud pública pueda aprobarse con la misma flexibilidad que la agenda interna, `CALENDAR_REQUEST` ahora sigue la misma política privada.
