# Shinobi Karaoke — guía para agentes de código

Software libre (GPL-3.0-or-later) y gratuito para crear karaokes en el escritorio: fuente (archivo/YouTube) → separación voz/instrumental → letra → editor (estilo + sincronía) → borrador/lista → reproductor a pantalla completa.

Idioma del proyecto: **español** (código de dominio, textos de interfaz, documentación y mensajes de commit).

## Trabajo en curso
- Se trabaja por **features**, sin fases ni versiones planeadas. La lista única está en `docs/backlog.md`: empieza por aquí.
- Cada feature va en su rama `feature/<nombre>`, creada desde `develop`, con `docs/` en una rama del mismo nombre si cambia la documentación, y vuelve a `develop` en su propio PR.
- Cuando el usuario decide hacer un **corte**, se elige el número, se ensayan los instaladores desde `develop` y sale una versión estable hacia `main` (`docs/workflow.md`).

## Dónde está cada cosa
- `app/`: Electron + React + TypeScript. `src/main/` (estado y disco), `src/preload/`, `src/renderer/src/` (interfaz), `src/shared/` (esquemas Zod, contratos IPC y reglas de dominio puras), `e2e/` (Playwright).
- `worker/`: worker Python gestionado con uv; JSON Lines por stdout. Un cambio de protocolo toca `app/src/shared/` y `worker/shinobi_worker/` (`protocolo.py`, `errores.py`).
- `docs/`: documentación (submódulo). Alcance en `00-vision-y-alcance.md`, pipeline en `01-pipeline.md`, visión técnica en `arquitectura.md`, decisiones en `adr/`, specs de vistas en `ux/`, tareas en `tareas/`, pruebas en `pruebas.md`.
- `lanzamientos/`: notas de versión y recursos de publicación.

## Forma de trabajar
Un solo agente principal lleva cada tarea de principio a fin: decide, diseña, implementa y verifica. No hay roles ni traspasos. Los formatos de tarea y pregunta están en `docs/02-flujo-de-agentes.md`.

1. **Explora**: lee la tarea, los ADR y specs que enlaza y las «Notas de implementación» de sus dependencias, que deben estar `Hecha`.
2. **Planifica** si el cambio toca varios archivos o el enfoque no está claro; si el cambio es pequeño, hazlo directamente. Si falta una decisión técnica o la spec de una vista, escríbela antes de implementar.
3. **Implementa** solo lo que pide la tarea (estado `En curso`), con los textos de la spec al pie de la letra.
4. **Verifica** con los comandos de abajo y muestra el resultado real. Si algo falla o no se ha probado, dilo.
5. **Cierra**: «Notas de implementación» rellenas si hay tarea, y la feature en «Hecho desde el último corte» de `docs/backlog.md`.

Procedimientos detallados (en Claude Code son skills; con otra herramienta, lee el archivo cuando toque):
- Decisión tecnológica, ADR o desglose en tareas: `.claude/skills/decision-tecnica/SKILL.md`
- Crear o cambiar una vista: `.claude/skills/spec-ux/SKILL.md`
- Críticos E2E, fallos del CI y guías manuales: `.claude/skills/pruebas-y-ci/SKILL.md`

## Reglas
- **Alcance**: no añadas funcionalidades fuera del alcance autorizado. Las ideas nuevas se registran en `docs/propuestas/` (una por archivo) y decide el usuario.
- **Decisiones abiertas** de producto o diseño: aplica la opción que recomiendes, anótala como provisional en una pregunta `Para: usuario` en `docs/preguntas/` y sigue. No cubre acciones hacia fuera o difíciles de deshacer (etiquetar, publicar una Release, fusionar un PR, borrar datos): esas necesitan orden expresa.
- **Tecnologías**: ninguna librería, servicio ni patrón fuera de los ADR aceptados. Si hace falta uno, primero su ADR.
- **Interfaz**: antes de implementarla debe existir su spec en `docs/ux/`.
- **Datos**: nunca escribas en la carpeta de datos real del usuario ni copies letras reales al repositorio. Las pruebas usan copias temporales o la semilla; los fixtures, solo audio generado y letras inventadas.
- **Notas propias**: borradores, referencias a productos ajenos y valoraciones legales van en `notas-locales/`, que git ignora. En `docs/` solo entra la función, sin nombrar ni enlazar esos productos. Nada del repositorio puede depender de esa carpeta. No guardes ahí claves ni contraseñas.
- **Seguridad de Electron** (ADR 0008): todo lo que llega por IPC se valida con Zod en main; el renderer nunca recibe rutas absolutas (usa `shinobi-media://`); la app empaquetada ignora las variables `SHINOBI_*`, salvo `SHINOBI_DATOS`.
- **Archivos compartidos** (`shared/ipc.ts`, `shared/canales.ts`, `preload/index.ts`, `main/index.ts`, `main/ipc/handlers.ts`, `renderer/src/App.tsx`): cambios mínimos y aditivos.
- **No formatees globalmente** (`npm run format`, `ruff format .`): solo los archivos que tocas.
- **Pregunta siempre antes** de cada commit, push, PR, fusión o etiqueta, también en `docs/`. Di qué incluye y a qué rama va. Un permiso vale solo para esa acción.

## Comandos
Requisitos: Node 24 (`app/.nvmrc`), uv 0.13.7 y Python 3.12 (lo instala uv).

```sh
# En app/
npm install
npm run typecheck && npm run lint && npm run format:check   # siempre antes de dar una tarea por terminada
npm run test:cambios                      # Vitest de los archivos cambiados sin commit
npx vitest run src/shared/letra.test.ts   # un archivo; -t "nombre" para una prueba
npm run test:e2e:criticos                 # si tocas main/, preload/, shared/ o el flujo principal
npm run test:e2e:cambios                  # specs E2E cambiadas
npm run build && npx playwright test e2e/editor.spec.ts     # una spec concreta
npm run semilla && npm run dev            # app con una biblioteca de ejemplo en app/.datos-dev

# En worker/
uv sync --locked
uv run ruff check . && uv run ruff format --check .
uv run pytest                             # sin red ni descargas
```

- Los E2E y los tests de integración necesitan `uv` en el PATH o en `SHINOBI_UV`, y `uv sync` hecho en `worker/`.
- Tipos, lint y formato usan Bun, que se instala con `npm install`; todo lo demás sigue con Node y npm (ADR 0031). Para formatear un archivo: `npm run format -- <archivo>`.
- Las pruebas son feedback, no cobertura. No ejecutes `npm test` completo ni la suite E2E entera salvo que se pida: la regresión es del CI. No lances dos `vitest` a la vez.
- Antes de tratar un fallo como regresión, mira los casos conocidos en `docs/pruebas.md`.
- Las pruebas con red son opt-in: `SHINOBI_TESTS_RED=1` (Vitest/Playwright) y `-m red` / `-m pesado` (pytest).

## Documentación en un repositorio aparte
`docs/` es un submódulo: [`shinobi-karaoke/shinobidocs`](https://github.com/shinobi-karaoke/shinobidocs). Toda la documentación generada va ahí.
- Si `docs/` está vacío: `git submodule update --init`.
- Un cambio de documentación son dos commits, en este orden (no es permiso para hacerlos): primero dentro de `docs/`, en la rama `feature/<nombre>` de shinobidocs, y después `git add docs` aquí, junto con el código al que acompaña. La rama de `docs/` se fusiona en su `main` antes de fusionar la feature en `develop`. Detalle en `docs/workflow.md` («Dos repositorios»).
- El puntero de `develop` y `main` apunta siempre a un commit ya subido de `main` de shinobidocs.
- El CI no descarga el submódulo: nada que se construya o se pruebe puede leer de `docs/`. Lo que la publicación necesita vive en `lanzamientos/` (notas en `lanzamientos/notas/<X.Y.Z>/<versión>.md`).
- Pruebas de concepto: `docs/spikes/`. Capturas de revisión: `docs/ux/revisiones/<feature>/`.
