# Oportunidades estratégicas (backlog)

Backlog de propuestas del Strategist. No son tareas ejecutables: el Supervisor
sólo las promueve al roadmap tras aprobación/priorización humana.

Máximo 5 abiertas (estado `PROPOSED`).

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

### STRATEGIC-002 — Reactivación automática de clientes inactivos

- id: STRATEGIC-002
- título: Reactivación automática de clientes inactivos (win-back)
- problema/oportunidad: el sistema ya sabe quién no vuelve — hay `Cliente`, `Turno` histórico y
  `Venta` por cuenta — pero no hay ninguna acción sobre esa base. La ventana de 24h de Meta y el
  costo por conversación hacían inviable el saliente proactivo; WAHA lo remueve. Un segmento
  "sin turno hace N días" con envío controlado y opt-out convierte datos muertos en facturación.
- referencia competitiva: el saliente masivo suele ser un add-on pago (o directamente inviable)
  en plataformas atadas a la API oficial. Con canal propio es una capacidad incluida.
- impacto esperado: ingreso incremental atribuible por campaña, sin adquisición de clientes nuevos.
  Es el argumento de upgrade de plan más fuerte que habilita la apuesta WAHA.
- esfuerzo estimado: M/L — segmentación por inactividad, plantilla por cuenta, ejecución acotada,
  registro de resultado y opt-out por cliente. Depende de STRATEGIC-003 antes de subir volumen.
- prioridad sugerida: P2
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
- prioridad sugerida: P2 — pasa a P1 antes de habilitar campañas o cualquier envío masivo.
- estado: PROPOSED
- fecha: 2026-08-23
- origen: corrida Strategist (remaining_tasks=2)
