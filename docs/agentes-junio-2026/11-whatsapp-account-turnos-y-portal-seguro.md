# 11 — WhatsApp ACCOUNT, turnos y portal seguro

## Objetivo

Explicar el estado vigente de la integración WhatsApp y portal seguro para turnos, especialmente:

- separación `PLATFORM` vs `ACCOUNT`;
- eventos automáticos de turnos por WhatsApp;
- Embedded Signup owner;
- mensaje de prueba;
- confirmación, recordatorio, cancelación y reprogramación;
- portal seguro del cliente;
- decisión actual: “Necesito cambiar turno” = cancelar + reservar otro;
- qué NO debe hacer Copilot en próximos slices.

## Regla madre de canales

```text
PLATFORM = BarberOS institucional.
ACCOUNT = número del salón / owner.
```

`PLATFORM` se usa para:

- consultas comerciales;
- demos;
- soporte comercial;
- onboarding;
- LANDING30;
- trial;
- avisos de cuenta BarberOS.

`ACCOUNT` se usa para:

- mensajes a clientes finales;
- confirmaciones;
- recordatorios;
- cancelaciones;
- reprogramaciones;
- mensajes derivados de turnos y portal del cliente.

Regla estricta:

```text
Nunca usar PLATFORM como fallback para clientes finales.
Si no hay ACCOUNT activo, no se envía WhatsApp automático.
```

## Archivos principales

- `apps/api/src/services/whatsapp-channel.service.ts`
  - resolución de canales;
  - PLATFORM legacy/persistido;
  - ACCOUNT por tenant;
  - storage seguro de token.
- `apps/api/src/services/whatsapp-embedded-signup.service.ts`
  - Embedded Signup owner;
  - conexión de canal ACCOUNT;
  - test send.
- `apps/api/src/services/appointment-whatsapp-notifications.service.ts`
  - `appointment_confirmed`;
  - `appointment_reminder_24h`;
  - `appointment_cancelled`;
  - `appointment_rescheduled`;
  - deduplicación por `TechnicalAuditLog`;
  - ACCOUNT only;
  - `lastError` y provider errors.
- `apps/api/src/services/turno-management.service.ts`
  - helper compartido de cancelación real de turnos.
- `apps/api/src/services/turno-reschedule.service.ts`
  - helper compartido de reprogramación real desde agenda interna;
  - hoy no expuesto al portal para autoservicio.
- `apps/api/src/services/public-booking-access.ts`
  - portal seguro;
  - confirmación;
  - cancelación;
  - cambio entendido como cancelar + reservar otro cuando hay turno aprobado.
- `apps/api/src/modules/turnos.ts`
  - agenda interna;
  - mutaciones reales del turno;
  - hooks hacia WhatsApp.
- `apps/api/src/modules/public.ts`
  - endpoints públicos del portal.
- `apps/web/src/pages/PublicBookingCustomerPortalPage.tsx`
  - UI del portal seguro.
- `apps/web/src/pages/PublicLandingPage.tsx`
  - flujo para reservar nuevo turno.

## Fases implementadas

- 1. `WhatsAppChannel` y scoping por canal.
- 2. Inbound/outbound channel-aware.
- 3. PLATFORM institucional: diagnóstico, checklist y bot.
- 4. ACCOUNT owner: Embedded Signup.
- 5. Mensaje de prueba desde ACCOUNT.
- 6. `appointment_confirmed`.
- 7. Deduplicación de confirmación.
- 8. `appointment_reminder_24h`.
- 9. Script operativo para reminder 24h.
- 10. `appointment_cancelled`.
- 11. `appointment_rescheduled` sólo para reprogramación real desde agenda.
- 12. Portal seguro:
  - cancelar turno aprobado = cancelación real;
  - cambiar turno aprobado = cancelar + reservar otro;
  - no reprogramación autoservicio real todavía.

## Eventos WhatsApp vigentes

| Evento | Disparador | Canal | Deduplicación | Nota |
|---|---|---|---|---|
| `appointment_confirmed` | Turno queda confirmado | ACCOUNT | Por Turno + `providerMessageId` | No fallback |
| `appointment_reminder_24h` | Sweep/cron interno | ACCOUNT | Por Turno + evento | Script operativo |
| `appointment_cancelled` | Turno pasa a `CANCELADO` | ACCOUNT | Por Turno + evento | Portal puede dispararlo si cancela real |
| `appointment_rescheduled` | Agenda interna cambia fecha/hora/profesional/servicio | ACCOUNT | Por firma del nuevo estado | No se usa para “cambiar” desde portal |

## Portal seguro — regla vigente

```text
Confirmar asistencia:
- registra confirmación del cliente.

No puedo asistir:
- cancela el Turno real si ya estaba aprobado.
- cierra la request.
- puede disparar appointment_cancelled.
- muestra CTA para reservar otro turno.

Necesito cambiar el turno:
- NO reprograma el turno existente.
- NO crea una nueva request automáticamente.
- NO vuelve la request a PENDING.
- pide confirmación y resuelve como cancelar + reservar otro.
- muestra CTA “Reservar nuevo turno”.
```

Frase clave:

```text
Cliente cambia turno = cancelar + nueva reserva.
Barbería reprograma turno desde agenda = appointment_rescheduled.
```

## Decisiones de producto

- No conviene por ahora reprogramación autoservicio real desde portal.
- No implementar endpoints:
  - `GET /api/public/booking-access/:token/reschedule-options`
  - `POST /api/public/booking-access/:token/reschedule`
- No meter UI de slots en portal todavía.
- No hacer conversación larga por WhatsApp para elegir horarios.
- WhatsApp debe ser aviso final, no exploración de horarios.
- La nueva reserva debe pasar por la landing pública existente.

## Script de reminder 24h

Comando:

```text
npm run whatsapp:appointment-reminder-24h -w @barberos/api
```

Ejemplo de cron:

```text
0 * * * * cd /ruta/al/repo && npm run whatsapp:appointment-reminder-24h -w @barberos/api >> /var/log/barberos/appointment-reminder-24h.log 2>&1
```

Aclaraciones:

- corre directo contra servicio interno;
- no usa endpoint HTTP con JWT de Superadmin;
- no inventa auth machine-to-machine;
- depende del cron del servidor.

## Validaciones finales conocidas

```text
npm run test:file -w @barberos/api -- src/modules/public.booking.test.ts
# 48/48 OK

npm run test:file -w @barberos/api -- src/modules/communications.whatsapp-owner.test.ts
# 34/34 OK

npm run test:file -w @barberos/api -- src/modules/turnos.overlap.test.ts
# 9/9 OK

npm run build -w @barberos/api
# OK

npm run build -w @barberos/web
# OK
```

Test focal web usado para el portal:

```text
npm run test -w @barberos/web -- src/pages/PublicBookingCustomerPortalPage.test.tsx
# 2/2 OK
```

Las validaciones listadas arriba corresponden al estado verificado en la misma sesión del stream WhatsApp / portal seguro de junio de 2026.

## Próximos slices recomendados

- 1. Limpiar/partir commit si hiciera falta.
- 2. UI/UX polish del portal seguro.
- 3. Documentar operación del cron en deploy.
- 4. Eventual configuración owner para activar/desactivar WhatsApp por tipo de evento.
- 5. Mucho más adelante: evaluar reprogramación autoservicio real sólo si se centralizan disponibilidad, precio, duración, profesional y servicio sin duplicar reglas.

## No hacer

- No usar PLATFORM para clientes finales.
- No fallback a config global.
- No crear bot conversacional por salón todavía.
- No reprogramar desde portal seguro en esta etapa.
- No crear una nueva request cuando el cliente quiere cambiar un turno aprobado.
- No volver la request a PENDING por cambio de turno aprobado.
- No duplicar reglas de disponibilidad.
- No tocar pagos, caja, cobros, Mercado Pago, Rebill ni provider selection.
- No usar `prisma db push`.
- No tocar `.env.production`.
- No agregar secretos al repo.