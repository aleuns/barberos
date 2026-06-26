# Comunicación con clientes — Solicitudes públicas, email y portal seguro

Actualización posterior:
El criterio vigente sobre WhatsApp ACCOUNT, portal seguro, cancelación real y “cambiar turno = cancelar + reservar otro” está documentado en `11-whatsapp-account-turnos-y-portal-seguro.md`. Si hay diferencia entre este documento y el 11, tomar el 11 como criterio más reciente.

## Fecha de trabajo

1 y 2 de junio de 2026.

## Contexto

Se trabajó sobre la comunicación con clientes que dejan teléfono y email en la landing pública de una barbería/salón.

El objetivo fue mejorar el flujo cuando una solicitud pública necesita confirmación, edición, reenvío o acción del cliente.

## Reglas funcionales

El sistema debe poder:

- crear solicitudes públicas desde landing;
- permitir gestión interna desde `Solicitudes públicas`;
- reenviar email desde cuenta transaccional;
- usar `Reply-To` del salón;
- incluir link seguro para el cliente;
- permitir acciones limitadas sin login;
- no tocar caja, ventas ni pagos desde acciones públicas.

## Email transaccional

Regla:

```text
From: cuenta transaccional del sistema
Reply-To: email público del salón, si está configurado
```

Ejemplo:

```text
From: Barberos.Fashion Turnos <turnos@barberos.fashion>
Reply-To: Rulos Josefina <email público del salón>
```

Esto permite que el cliente responda y la respuesta vaya al salón, sin usar el cliente de correo local del operador.

## Reenvío de email

Desde `Solicitudes públicas`, la acción de reenviar email debe:

- usar SMTP/configuración transaccional de la plataforma;
- incluir datos de la solicitud;
- incluir link seguro al portal del cliente;
- actualizar fecha de último email enviado;
- informar si el envío fue exitoso o falló.

## Portal seguro del cliente

Ruta esperada:

```text
/booking/:token
```

El token no debe exponer ID interno directo.

Propiedades esperadas:

- token aleatorio;
- persistido hasheado;
- puede expirar;
- puede revocarse;
- registra último uso;
- rate limiting.

## Acciones del cliente

Desde el portal, el cliente puede:

1. Confirmar horario.
2. Solicitar cambio.
3. Cancelar solicitud/turno según estado.
4. Ver resumen de su reserva.
5. Contactar al salón.

## Confirmar

Efecto:

- registra confirmación del cliente;
- notifica internamente;
- no crea venta;
- no cobra;
- no toca caja.

## Solicitar cambio

Efecto:

- registra mensaje/preferencia del cliente;
- notifica internamente;
- no mueve turno automáticamente;
- el salón decide.

## Cancelar

Regla por estado:

- Si la solicitud sigue pendiente: puede pasar a cancelada.
- Si ya fue aprobada y existe turno: no se cancela destructivamente desde el portal; se registra intención de cancelación y se notifica a operación.

Motivo:

```text
Evitar que una acción pública sin login borre agenda, ventas o caja asociada.
```

## Aprobación interna

Al aprobar una solicitud pública:

- debe validar disponibilidad;
- debe respetar política de solapamiento;
- crea el `Turno`;
- guarda `approvedTurnoId`;
- registra auditoría;
- notifica.

## Notificaciones in-app

Eventos relevantes:

- `APPOINTMENT_REQUEST_CREATED`;
- `APPOINTMENT_REQUEST_UPDATED`.

Se usan para badge, toast, sonido y navegación hacia solicitud.

## No hacer

- No usar cliente de correo local del usuario.
- No enviar desde la casilla personal del salón.
- No exponer IDs internos públicos.
- No permitir que el cliente mueva turnos automáticamente.
- No permitir cancelaciones destructivas de turnos aprobados desde link público.
- No tocar caja/ventas/cobros desde portal público.

## Tests esperados

Backend:

- Reenvío email usa remitente transaccional.
- Reenvío email usa `Reply-To` del salón si existe.
- Portal usa token válido, no ID interno.
- Confirmar registra `customerConfirmedAt`.
- Solicitar cambio registra mensaje y preferencias.
- Cancelar pendiente cambia estado.
- Cancelar aprobado no destruye turno.
- Aprobar solicitud completa `approvedTurnoId`.

Frontend:

- `Solicitudes públicas` muestra acción reenviar email.
- Portal muestra resumen y acciones.
- Acciones muestran feedback claro.
- La UI no expone navegación interna.
