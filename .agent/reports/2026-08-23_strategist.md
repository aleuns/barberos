# Reporte Strategist — 2026-08-23

Disparo: roadmap operativo con 2 tareas abiertas (WAHA-005, WAHA-006). Corrida no
bloqueante, en paralelo al loop operativo.

## Contexto leído

`AGENTS.md`, `.agent/roles/strategist.md`, `.agent/state/status.json`,
`.agent/state/roadmap.md`, `.agent/strategic/opportunities.md`, y para fundamentar:
`docs/evolucion-turnogestor/01-vision-producto-y-negocio.md`,
`06-plan-de-ejecucion-pendiente.md`, `10-estado-y-proximo-paso.md`,
`lineas-de-trabajo/19-canal-whatsapp-y-provider.md`.

## Estado del backlog

Antes: 0 oportunidades `PROPOSED`. No hubo que fusionar ni descartar.
Después: 3 `PROPOSED` (queda margen de 2 sobre el máximo de 5).

## Propuestas agregadas

| id | título | prioridad |
|---|---|---|
| STRATEGIC-001 | Confirmación accionable de turnos y métrica de ausentismo | P1 |
| STRATEGIC-002 | Reactivación automática de clientes inactivos (win-back) | P2 |
| STRATEGIC-003 | Entrega confiable y anti-bloqueo del canal WhatsApp | P2 → P1 antes de volumen |

## Razonamiento

La épica WAHA está por cerrar cuatro tareas de infraestructura de canal (provider,
envío, webhook, sesiones) sin ninguna capacidad de negocio nueva encima. El valor de
WAHA no es el canal: es lo que el canal habilita al caer la ventana de 24h y el costo
por conversación de Meta. Las tres propuestas son esa capa.

- **001** cierra el círculo del recordatorio que hoy es unidireccional (la ingesta lee
  sólo `message.text.body` y ninguna respuesta mueve el turno). Es la métrica con la
  que un salón justifica la suscripción, y reutiliza transiciones de Agenda existentes.
- **002** monetiza datos que ya existen (`Cliente` + histórico de `Turno`/`Venta`) y hoy
  no accionan nada.
- **003** protege la apuesta: la Línea 19 ya registra ausencia de retries y rate
  limiting, y el riesgo de bloqueo de número como costo de WAHA. Un bloqueo no pierde
  un mensaje, deja sin canal a la cuenta entera.

Dependencia sugerida: 003 antes de subir el volumen de 002.

## Descartado en esta corrida

- Deploy de los 50 commits pendientes y las dos migraciones destructivas: riesgo P0 real,
  pero ya está registrado en `06-plan-de-ejecucion-pendiente.md` y es decisión operativa
  con ventana y backup, no oportunidad estratégica.
- Capacidades TurnoConsulta (E1–E4) y edición de presets desde Superadmin (B10): ya
  figuran como PROPUESTA/BLOQUEADA en el plan; duplicarlas no agrega información.

## Límites respetados

- Sin cambios en código de producto, `status.json` ni `roadmap.md`.
- Sin tareas ejecutables, commit, push, deploy ni migraciones.
- Escritura sólo en `.agent/strategic/opportunities.md` y este reporte.

## Siguiente paso

Priorización humana. El Supervisor no promueve nada al roadmap sin esa aprobación.
