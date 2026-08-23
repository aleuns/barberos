# Agent Dashboard

Dashboard local read-only para observar el estado multiagente.

Arranque:

```bash
node tools/agent-dashboard/server.mjs
```

Abrir:

http://localhost:4177

Fuente:
`.agent/state/status.json`

No usa base de datos, autenticación, sockets ni dependencias externas.
Refresca cada 5 segundos.
