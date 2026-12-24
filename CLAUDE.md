@AGENTS.md

## Solo para Claude Code
- Las instrucciones del proyecto se editan en `AGENTS.md`; aquí solo va lo específico de Claude Code.
- Trabaja en la sesión principal. No crees agentes por rol en `.claude/agents/`. Usa un subagente integrado solo para búsquedas amplias que llenarían el contexto o para una revisión independiente del diff (`/code-review`), nunca para repartir una tarea.
