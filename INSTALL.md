# Instalación — sistema multiagente TurnoGestor

Copiar el contenido del ZIP en la raíz del repo:

```
~/dev/barberos/
```

Esto agrega/reemplaza únicamente:

- `.agent/`
- `tools/agent-dashboard/`
- `tools/agent-orchestrator/`
- `.vscode/tasks.json`
- `INSTALL.md`

No toca AGENTS.md ni código de producto.

## Launchers DeepSeek / Claude Code

Requeridos en WSL:

- `claude-ds-pro` → debe usar el modelo `deepseek-v4-pro`
- `claude-ds-flash` → debe usar el modelo `deepseek-v4-flash`

Contexto deseado: `CLAUDE_CODE_MAX_CONTEXT_TOKENS=1000000`.

El Orchestrator y las tasks de VS Code ya inyectan esa variable. No se guardan API keys ni secretos en el repo; los launchers viven fuera de él (p. ej. `~/bin/`) y no se versionan.

Notas:

- No cambiar API keys dentro del repo.
- El warning `claude.ai connectors are disabled` es esperable con API externa; ignorarlo.
- No bloquear por `unrecognized_model` si el modelo responde correctamente.

## Uso desde VS Code

1. Abrir el repo en WSL.
2. `Ctrl+Shift+P` → `Tasks: Run Task`.
3. Ejecutar `AI: Orchestrator` (loop automático) o `AI: Supervisor` / `AI: Builder` / `AI: Reviewer` (individual).
4. `AI: Dashboard` → http://localhost:4177

## Flujo

`Supervisor → Builder → Reviewer → Commit → Supervisor`.

El Strategist es manual; el Orchestrator no lo lanza.

## Tests para agentes

```bash
npm run test:agent                          # reset seguro + suite completa
npm run test:agent:file -- src/foo.test.ts  # reset + test focal
```

El reset valida que la base sea local y `*_test` antes de cualquier operación destructiva.
