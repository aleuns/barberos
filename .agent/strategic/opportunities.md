# Oportunidades estratégicas (backlog)

Backlog de propuestas del Strategist. No son tareas ejecutables: el Supervisor
sólo las promueve al roadmap tras aprobación/priorización humana.

Máximo 5 abiertas (estado `PROPOSED`).

## Secuencia sugerida de promoción (no vinculante)

Con la épica WAHA completa (WAHA-001..006 DONE y commiteada) y el canal listo para el piloto real, el orden sugerido al priorizar:

1. STRATEGIC-003 (P2 → P1 al escalar el piloto): entrega confiable/anti-bloqueo protege el canal antes de volumen.
2. STRATEGIC-004 (P1): link de reserva público — motor de activación.
3. STRATEGIC-007 (P1): cobro online sobre 004 — reserva pagada (baja no-shows).
4. STRATEGIC-001 (P1): confirmación accionable y ausentismo sobre el canal vivo.
5. STRATEGIC-006 (P2): packs/abonos una vez que el cobro existe.

## Plantilla

### STRATEGIC-XXX — Título

- id: STRATEGIC-XXX
- título:
- problema/oportunidad:
- referencia competitiva: Naclix / otro / —
- impacto esperado:
- esfuerzo estimado:
- prioridad sugerida: P1 / P2 / P3
- estado: PROPOSED
- fecha:
- origen: corrida Strategist (remaining_tasks=N)

## Oportunidades

<!-- Las propuestas del Strategist se agregan debajo, una por sección. -->

### STRATEGIC-001 — Confirmación accionable de turnos y métrica de ausentismo

- id: STRATEGIC-001
- título: Confirmación accionable de turnos y métrica de ausentismo
- problema/oportunidad: hoy los recordatorios de `appointment-whatsapp-notifications.service.ts`
  son texto saliente sin retorno: la ingesta lee sólo `message.text.body` y ninguna respuesta
  del cliente cambia el estado del turno. El local no tiene número de ausentismo ni libera la
  franja del que no viene. Con WAHA cae la ventana de 24h, así que el recordatorio puede salir
  cuando conviene y la respuesta ("1 confirmo / 2 cancelo") puede mover el turno y liberar el slot.
- referencia competitiva: los verticales de agenda (Booksy/Fresha/Naclix) ofrecen recordatorio;
  pocos cierran el círculo con confirmación que libera agenda y ausentismo medido por profesional.
- impacto esperado: reduce la pérdida más visible y más fácil de atribuir del negocio (hora vacía).
  Es la métrica con la que un salón justifica pagar la suscripción. Reutiliza las transiciones de
  Agenda ya existentes; no inventa dominio nuevo.
- esfuerzo estimado: M — parseo de respuesta entrante sobre `conversation-engine.service.ts`,
  transición de turno, y un indicador de ausentismo en el resumen. Sin migración destructiva.
- prioridad sugerida: P1
- estado: PROPOSED
- fecha: 2026-08-23
- origen: corrida Strategist (remaining_tasks=2)

### STRATEGIC-003 — Entrega confiable y anti-bloqueo del canal WhatsApp

- id: STRATEGIC-003
- título: Entrega confiable y anti-bloqueo del canal WhatsApp
- problema/oportunidad: la Línea 19 registra que el envío saliente no tiene retries ni rate
  limiting, y la propia línea señala el riesgo de bloqueo de número como el costo de WAHA. Sobre
  un motor no oficial, un pico de saliente sin throttling puede costar el número del cliente:
  no es un mensaje perdido, es el canal completo de esa cuenta caído. Falta cola con reintento,
  límite de ritmo por sesión y visibilidad del estado de entrega.
- referencia competitiva: la API oficial absorbe esto del lado de Meta; al autohospedar, la
  confiabilidad pasa a ser responsabilidad —y diferenciador— del producto.
- impacto esperado: protege la apuesta WAHA completa y es prerrequisito de cualquier volumen.
  Sin esto, STRATEGIC-002 falla en silencio y erosiona la confianza en el canal.
- esfuerzo estimado: M — outbox con reintento y backoff, límite por sesión, y estado de entrega
  visible; se apoya en `waha-session.service` y en el registry de providers ya existentes.
- prioridad sugerida: P2 — sube a P1 al correr la primera sesión real (WAHA-006 ya aprobado y commiteado; el canal deja de ser piloto).
- estado: PROPOSED
- fecha: 2026-08-23
- origen: corrida Strategist (remaining_tasks=2)

### STRATEGIC-004 — Presencia pública: link de reserva online (agenda de autogestión)

- id: STRATEGIC-004
- título: Presencia pública — link de reserva online para el cliente
- problema/oportunidad: la captación de turnos es hoy 100% manual: el salón publica en
  Instagram/Google/WhatsApp pero el cliente no tiene dónde agendar solo, y cada turno entra por
  un humano. La visión lista "presencia pública" como configurable, pero no existe en el producto.
  Un link de reserva por profesional/servicio con disponibilidad real convierte el tráfico ya
  existente en turnos sin que el local toque la agenda.
- referencia competitiva: Booksy, Fresha y Naclix basan su propuesta de valor central en la página
  pública de reserva; es su principal motor de activación de salones nuevos.
- impacto esperado: desbloquea ventas y activación (criterio explícito de la visión): el salón deja
  de necesitar un humano 24/7 y el link se vuelve la puerta de entrada medible. Reutiliza agenda,
  disponibilidad real (C5) y la terminología por especialidad ya resuelta.
- esfuerzo estimado: L — página pública por cuenta, slots de disponibilidad por profesional/servicio,
  alta de turno sin sesión de owner y confirmación/cancelación del cliente. Sin migración destructiva;
  requiere definir el contrato de acceso público y su límite de abuso.
- prioridad sugerida: P1
- estado: PROPOSED
- fecha: 2026-08-23
- origen: corrida Strategist (remaining_tasks=2)

### STRATEGIC-006 — Packs, abonos y membresías (ingreso recurrente y cobro anticipado)

- id: STRATEGIC-006
- título: Packs, abonos y membresías (ingreso recurrente y cobro anticipado)
- problema/oportunidad: el núcleo comercial ya persiste `Venta`, cuentas corrientes y cobros, pero
  todo se cobra turno a turno: el salón no puede vender un "pack de 10 sesiones" ni una membresía
  mensual, no hay saldo a favor del cliente ni forma de imputar un turno contra un abono ya pagado.
  Eso deja fuera el cobro anticipado (mejor caja, menor ausentismo) y una palanca de retención, y
  obliga a cobrar servicio por servicio.
- referencia competitiva: Booksy (memberships), Fresha (packages) y Naclix comercializan paquetes y
  membresías como la primera palanca de retención y cash-flow que activan en un salón.
- impacto esperado: aumenta valor pago y retención (criterios de la visión): cobro anticipado que
  refuerza caja, saldo a favor que ancla al cliente al local y reduce no-shows. Reutiliza `Venta`,
  `MovimientoCuentaCliente` y `createCashMovement`; no inventa dominio nuevo.
- esfuerzo estimado: M — abono/paquete por cliente con saldo y vencimiento, alta como venta
  anticipada y descuento del saldo al confirmar/cobrar un turno. Sin migración destructiva; requiere
  decidir el contrato de vencimiento y no-expiración.
- prioridad sugerida: P2
- estado: PROPOSED
- fecha: 2026-08-23
- origen: corrida Strategist (remaining_tasks=2)

### STRATEGIC-007 — Cobro online (pasarela de pagos) para reserva y abonos

- id: STRATEGIC-007
- título: Cobro online — pasarela de pagos (MercadoPago) para reserva y abonos
- problema/oportunidad: todo cobro es hoy presencial o por cuenta corriente: `Venta` admite métodos
  de pago mixtos, pero no existe pasarela online. El link de reserva (004) sin cobro es sólo una
  "solicitud" que el local debe confirmar y que el cliente puede no honrar; los packs (006) no
  pueden cobrarse a distancia. Una pasarela (p. ej. MercadoPago, dominante en el mercado local)
  convierte la reserva en "reserva pagada" —baja no-shows— y habilita el cobro anticipado de abonos
  sin presencia física.
- referencia competitiva: Booksy, Fresha y Naclix monetizan y anclan al cliente vía pagos online
  (seña/pago completo); en LATAM, MercadoPago es la puerta de entrada estándar.
- impacto esperado: desbloquea ventas y aumenta valor pago (criterios de la visión); multiplica el
  valor de 004 (reserva que se cumple) y de 006 (abono cobrado a distancia). Reutiliza `Venta`,
  `createCashMovement` y los métodos de pago mixtos ya existentes; no inventa dominio nuevo.
- esfuerzo estimado: L — integración del proveedor, webhooks de pago, estados y conciliación; un
  método de pago online nuevo en `Venta`. Requiere decidir política de reembolsos y retención de seña.
- prioridad sugerida: P1 — secuenciado después de 004 (lo potencia) y antes de cobrar 006 a distancia.
- estado: PROPOSED
- fecha: 2026-08-23
- origen: corrida Strategist (remaining_tasks=1)
