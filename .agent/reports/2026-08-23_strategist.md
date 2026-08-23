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

---

# Reporte Strategist — 2026-08-23 (tercera corrida)

Disparo: 2 tareas abiertas en roadmap (WAHA-005 READY_FOR_REVIEW, WAHA-006 TODO). Corrida no
bloqueante, en paralelo al loop operativo.

## Estado del backlog

Antes: 5 `PROPOSED` (máximo). Se descartó una para hacer lugar y se agregó una. Queda en 5/5.

## Descartada en esta corrida

| id | título | motivo |
|---|---|---|
| STRATEGIC-002 | Reactivación automática de clientes inactivos (win-back) | La más contingente: depende del piloto de canal (WAHA-006) aún sin validar y de STRATEGIC-003 (entrega confiable) que todavía no existe; suma riesgo de bloqueo y cumplimiento de opt-out. Re-proponer cuando el canal esté probado en volumen. |

## Propuesta agregada en esta corrida

| id | título | prioridad |
|---|---|---|
| STRATEGIC-006 | Packs, abonos y membresías (ingreso recurrente y cobro anticipado) | P2 |

## Razonamiento

La apuesta WAHA ya cubre el canal (001/003), la presencia (004) y la visibilidad (005). El hueco
más alto no cubierto es la monetización recurrente: hoy todo se cobra turno a turno y el salón no
puede vender packs ni membresías. Es el upsell de retención y cash-flow que Booksy/Fresha/Naclix
activan primero, y reutiliza `Venta`, `MovimientoCuentaCliente` y `createCashMovement` sin dominio nuevo.

## Candidatas evaluadas y retenidas (sin slot libre)

- Facturación fiscal AFIP (Argentina): desbloquea ventas en el mercado local, pero es catch-up
  regulatorio, esfuerzo L y requiere validación legal. Alta prioridad para el mercado, no diferenciador.
- Recursos reservables (salas/equipos): listado en la visión, desbloquea TurnoConsulta y salones
  multi-puesto. P2/P3.

## Límites respetados

Sin cambios en código de producto, `status.json` ni `roadmap.md`. Sin tareas ejecutables, commit,
push, deploy ni migraciones. Escritura sólo en `.agent/strategic/opportunities.md` y este reporte.

## Siguiente paso

Priorización humana. El Supervisor no promueve nada sin aprobación. Backlog en 5/5 (máximo).

---

# Reporte Strategist — 2026-08-23 (cuarta corrida)

Disparo: 1 tarea abierta en roadmap (WAHA-006 BUILD). Corrida no bloqueante, en paralelo al loop
operativo.

## Estado del backlog

Antes: 5 `PROPOSED` (máximo). Descartada una (STRATEGIC-005) y agregada una (STRATEGIC-007). Queda
en 5/5.

## Descartada en esta corrida

| id | título | motivo |
|---|---|---|
| STRATEGIC-005 | Tablero de negocio (KPI cockpit) | Menor urgencia y solapada: su métrica de ausentismo ya vive en STRATEGIC-001, y un tablero de valor requiere datos operativos que el producto aún no acumula. Re-proponer cuando haya usuarios generando `Venta`/`Turno` en volumen. |

## Propuesta agregada en esta corrida

| id | título | prioridad |
|---|---|---|
| STRATEGIC-007 | Cobro online — pasarela de pagos (MercadoPago) para reserva y abonos | P1 |

## Razonamiento

Con el canal WAHA cubierto (001/003), presencia (004) y recurrencia (006) en el backlog, el hueco
más alto no cubierto es el cobro: todo se cobra presencial o por cuenta corriente. Una pasarela
convierte el link de reserva (004) en "reserva pagada" (baja no-shows) y habilita cobrar packs
(006) a distancia. Reutiliza `Venta`, `createCashMovement` y los métodos de pago mixtos ya
existentes; no inventa dominio nuevo. Es el motor de monetización de Booksy/Fresha/Naclix en LATAM.

## Candidatas evaluadas y retenidas (sin slot libre)

- Facturación fiscal AFIP: catch-up regulatorio, esfuerzo L, requiere validación legal (ya retenida).
- Recursos reservables (salas/equipos): listado en la visión, desbloquea TurnoConsulta (ya retenida).
- Sincronización de calendario (Google Calendar): útil para profesionales, P3.

## Límites respetados

Sin cambios en código de producto, `status.json` ni `roadmap.md`. Sin tareas ejecutables, commit,
push, deploy ni migraciones. Escritura sólo en `.agent/strategic/opportunities.md` y este reporte.

## Siguiente paso

Priorización humana. El Supervisor no promueve nada sin aprobación. Backlog en 5/5 (máximo).

---

# Reporte Strategist — 2026-08-23 (quinta corrida)

Disparo: 1 tarea abierta en roadmap (WAHA-006 BUILD, piloto del canal WAHA). Corrida no bloqueante,
en paralelo al loop operativo.

## Estado del backlog

5/5 (máximo). No se descartó ni se agregó: las cinco cubren el playbook completo de crecimiento
(presencia → cobro → retención) y son no-solapadas. Churnear degradaría calidad. En su lugar se
agregó una "Secuencia sugerida de promoción" no vinculante en `opportunities.md`.

## Evaluación de candidatas retenidas (sin slot libre)

- Facturación fiscal AFIP: catch-up regulatorio, esfuerzo L, no diferenciador. Sigue retenida.
- Recursos reservables (salas/equipos): listado en la visión y puerta de TurnoConsulta, pero L y sin
  demanda comprobada (principio #7). No desplaza a 006 (monetización del vertical ya validado).
- Google Calendar sync: P3. Reserve with Google/Instagram: amplificador de 004, no independiente.

## Razonamiento y señal de inflexión

El piloto WAHA (WAHA-006) es el punto de inflexión: al validarse, STRATEGIC-003 (entrega
confiable/anti-bloqueo) sube de P2 a P1, porque protege el canal antes de volumen. La segunda
vertical (TurnoConsulta) ya está secuenciada en el plan de ejecución (E1–E4), no duplica backlog.

## Límites respetados

Sin cambios en código de producto, `status.json` ni `roadmap.md`. Sin tareas ejecutables, commit,
push, deploy ni migraciones. Escritura sólo en `.agent/strategic/opportunities.md` y este reporte.

## Siguiente paso

Priorización humana. El Supervisor no promueve nada sin aprobación. Backlog en 5/5 (máximo).

---

# Reporte Strategist — 2026-08-23 (sexta corrida)

Disparo: 1 tarea abierta en roadmap (WAHA-006 READY_FOR_REVIEW, piloto implementado). Corrida no
bloqueante, en paralelo al loop operativo.

## Estado del backlog

5/5 (máximo). Sin fusiones ni descartes: las cinco son no-solapadas y forman el playbook completo
(presencia → canal → cobro → retención). Churnear degradaría calidad sin nueva información.

## Ajuste aplicado (no nueva propuesta)

WAHA-006 avanzó de BUILD a READY_FOR_REVIEW: la validación real del canal es inminente. Se actualizó
`opportunities.md` para reflejarlo:

- STRATEGIC-003: el gatillo de P2→P1 ahora es concreto ("al aprobarse WAHA-006 y correr la primera
  sesión real"). No se promueve aún: implementado ≠ canal validado con tráfico.
- "Secuencia sugerida de promoción": actualizado el encabezado a ese estado.

## Candidata retenida (siguiente en reemplazo cuando se libere un slot)

- **Importación de cartera / migración de datos (Excel/CSV)**: `AGENTS.md` la lista como limitación
  vigente ("No Excel import/export"). Es el freno de adopción más directo: un salón con cartera en
  papel/Excel no migra si debe retipear. Es activación/switch-cost, el hueco que el playbook actual
  no cubre (no hay palanca de adquisición por migración). Referencia: Booksy/Fresha ofrecen import
  de onboarding. P2, esfuerzo M. No desplaza a 006 mientras no haya demanda de migración comprobada.

## Razonamiento

El cuello de botella del backlog ya no es ideación sino priorización humana: cinco oportunidades
`PROPOSED` sin promoción acumulada. Agregar una sexta idea o rotar una de las cinco es ruido; el
aporte real es dejar la decisión lista para cuando el piloto valide (003 → P1) y tener identificado
el siguiente hueco (importación de cartera) sin quemar el slot.

## Límites respetados

Sin cambios en código de producto, `status.json` ni `roadmap.md`. Sin tareas ejecutables, commit,
push, deploy ni migraciones. Escritura sólo en `.agent/strategic/opportunities.md` y este reporte.

## Siguiente paso

Priorización humana. El Supervisor no promueve nada sin aprobación. Backlog en 5/5 (máximo).

---

# Reporte Strategist — 2026-08-23 (séptima corrida)

Disparo: roadmap operativo sin trabajo (0 tareas TODO/BUILD/READY_FOR_REVIEW); épica WAHA completa
(WAHA-001..006 DONE y commiteada). Corrida no bloqueante, en paralelo al loop operativo.

## Estado del backlog

5/5 (máximo). Sin fusiones ni descartes: las cinco siguen no-solapadas (presencia → canal → cobro →
retención). Churnear degradaría calidad sin nueva información.

## Ajuste aplicado (no nueva propuesta)

WAHA-006 pasó de READY_FOR_REVIEW a DONE/commiteado: la épica quedó cerrada y el roadmap vacío. Se
actualizó `opportunities.md` para reflejarlo:

- "Secuencia sugerida de promoción": encabezado al estado DONE.
- STRATEGIC-003: primera mitad del gatillo P2→P1 (aprobación de WAHA-006) cumplida; sigue P2 hasta
  correr la primera sesión real. No se promueve: implementado/commiteado ≠ canal validado con tráfico.

## Razonamiento

El cuello de botella dejó de ser ideación: cinco `PROPOSED` sin promoción y roadmap vacío. El próximo
movimiento es del Supervisor/humano: elegir la siguiente épica (004/007/001 son candidatas naturales)
o cerrar. Agregar o rotar una sexta idea es ruido.

## Límites respetados

Sin cambios en código de producto, `status.json` ni `roadmap.md`. Sin tareas ejecutables, commit,
push, deploy ni migraciones. Escritura sólo en `.agent/strategic/opportunities.md` y este reporte.

## Siguiente paso

Priorización humana de la próxima épica. El Supervisor no promueve nada sin aprobación. Backlog en 5/5.
