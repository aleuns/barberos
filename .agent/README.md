# TurnoGestor Multiagent Control

Objetivo: coordinar trabajo autónomo y semiautónomo de agentes dentro del repositorio sin reemplazar las reglas existentes de AGENTS.md y docs/.

Principios:

- AGENTS.md y la documentación vigente siguen siendo la fuente de verdad del proyecto.
- Los archivos de .agent coordinan roles, estado y handoffs. No duplican políticas extensas.
- Ningún agente puede asumir que una propuesta está aprobada sólo porque aparece en strategic/.
- El Strategist propone (es manual; el Orchestrator no lo lanza). El Supervisor prioriza sólo trabajo autorizado.
- Builder implementa y ejecuta tests focales + regresión. Reviewer valida y aprueba o devuelve.
- Commit, push, deploy y migraciones productivas requieren las reglas explícitas del proyecto.
- El commit tras APPROVED lo ejecuta el Orchestrator de forma determinista.

Flujo canónico:

`Strategist (manual) → Strategic backlog → aprobación → Roadmap → Supervisor → Builder → Reviewer → Commit → Supervisor`.

No existe un agente QA separado: los tests focales los ejecuta el Builder y las regresiones las valida el Reviewer.

Archivos clave:

- roles/: contrato de cada rol (supervisor, builder, reviewer, strategist).
- state/status.json: estado lógico canónico (schemaVersion 2): `status`, `currentTask`, `currentAgent`, `roadmap`, `knownIssues`, `tests {focal, regression, build}`, `activity`. El progreso se deriva del roadmap (DONE/total), no se persiste.
- state/runtime.json: estado efímero del Orchestrator (PID, proceso, watchdog). No se versiona.
- state/current-task.md: única tarea activa.
- state/roadmap.md: trabajo autorizado y priorizado.
- strategic/opportunities.md: propuestas todavía no aprobadas.
- reports/: resultados de ejecución (builder, reviewer, commit) y review.
- skills/: procedimientos reutilizables.

Tests para agentes:

- `npm run test:agent` — reset seguro de DB de test + suite completa.
- `npm run test:agent:file -- <archivo>` — reset + test focal.
- El reset valida que la DB sea local y `*_test` antes de cualquier operación destructiva; nunca toca dev ni producción.

Regla WIP sugerida:

- máximo 5 oportunidades estratégicas abiertas;
- máximo 2 épicas en diseño;
- máximo 1 épica grande en desarrollo;
- máximo 1 current-task activa.
