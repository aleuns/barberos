# Reporte Strategist — 2026-08-23 (segunda corrida)

Disparo: roadmap operativo con 2 tareas abiertas (WAHA-005 BUILD, WAHA-006 TODO). Corrida no
bloqueante, en paralelo al loop operativo.

## Contexto leído

`AGENTS.md`, `.agent/roles/strategist.md`, `.agent/state/status.json`,
`.agent/state/roadmap.md`, `.agent/strategic/opportunities.md`, y para fundamentar:
`docs/evolucion-turnogestor/01-vision-producto-y-negocio.md` y `06-plan-de-ejecucion-pendiente.md`.

## Estado del backlog

Antes: 3 oportunidades `PROPOSED` (STRATEGIC-001/002/003, todas del canal WhatsApp).
Después: 5 `PROPOSED` (se alcanzó el máximo; no quedó margen). No fue necesario fusionar ni descartar.

## Propuestas agregadas en esta corrida

| id | título | prioridad |
|---|---|---|
| STRATEGIC-004 | Presencia pública — link de reserva online | P1 |
| STRATEGIC-005 | Tablero de negocio (KPI cockpit) para Owner | P2 |

## Razonamiento

Las tres propuestas previas cubren qué habilita el canal WAHA. Estas dos amplían la mira a las
capacidades de producto que la visión ya declara ("presencia pública", "reportes base") pero que
no existen, y que son el núcleo de la propuesta de valor de Booksy/Fresha/Naclix:

- **004** convierte el tráfico que el salón ya genera (Instagram/Google/WhatsApp) en turnos sin un
  humano, reutilizando la disponibilidad real ya resuelta en C5. Es el principal motor de activación.
- **005** vuelve visible el valor ya persistido (`Venta`/`Turno`/`MovimientoInventario`) y sostiene
  la decisión de renovar. Complementa a 001 (ausentismo puntual) con la vista agregada del negocio.

## Descartado en esta corrida

- Multi-sucursal y matriz de roles avanzada: real, pero es expansión de dominio costosa y sin
  demanda validada; va contra el principio de "construcción vertical por demanda comprobada".
- TurnoConsulta (E1–E4) y edición de presets (B10): ya figuran como PROPUESTA/BLOQUEADA en el plan;
  duplicarlas no agrega información.

## Límites respetados

- Sin cambios en código de producto, `status.json` ni `roadmap.md`.
- Sin tareas ejecutables, commit, push, deploy ni migraciones.
- Escritura sólo en `.agent/strategic/opportunities.md` y este reporte.

## Siguiente paso

Priorización humana. El Supervisor no promueve nada al roadmap sin esa aprobación. El backlog está
en el máximo (5); la próxima corrida deberá fusionar o descartar antes de agregar nuevas.
