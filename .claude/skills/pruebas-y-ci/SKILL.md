---
name: pruebas-y-ci
description: Mantiene la suite crítica E2E de Shinobi Karaoke, clasifica fallos del CI y escribe guías de verificación manual. Úsala cuando falle el CI, cambie el flujo principal o haya que preparar una guía en docs/Test-manuales/.
---

# Pruebas, CI y guías manuales

Lee antes `docs/pruebas.md` (niveles, reglas y fallos conocidos) y mantenlo al día.

## Suite crítica (`app/e2e/criticos/`, `@critico`)
Cubre solo el flujo principal: Inicio → Biblioteca → Añadir canción → Letra → Editor → Reproductor. Pocas pruebas, deterministas, sin red y con dobles (ADR 0007 y 0009). Actualízala si cambia ese flujo; lo demás es secundario.

## Fallos del CI
1. `gh run list` y `gh run view <id> --log-failed`.
2. Clasifica cada fallo con pruebas del registro: **regresión** (tarea y archivo responsables), **inestable** (causa probable) o **de entorno**.
3. Corrige la causa. No tapes una regresión relajando la prueba; en las inestables, arregla esperas, selectores o dobles.
4. Anota la clasificación en el informe de la fase y, si puede repetirse, en `docs/pruebas.md`.

## Guías manuales
Escríbelas en `docs/Test-manuales/<versión>/` con `docs/Test-manuales/plantilla.md`: pasos concretos, resultado esperado y casilla por paso, para seguirlas sin conocer el código. Solo lo que necesita a una persona o hardware real.
