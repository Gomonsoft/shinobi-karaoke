---
name: decision-tecnica
description: Toma y documenta decisiones técnicas de Shinobi Karaoke (ADR) y desglosa el trabajo en tareas. Úsala al elegir una librería, modelo, servicio o patrón, al cambiar la arquitectura o al planificar una fase.
---

# Decisión técnica y desglose

## Decidir
1. Lee `docs/00-vision-y-alcance.md`, `docs/arquitectura.md` y los ADR relacionados. No contradigas uno aceptado: crea otro que lo sustituya.
2. Investiga en la web si el estado del arte puede haber cambiado y cita las fuentes. Compara al menos dos alternativas.
3. Decide con estos criterios, en este orden:
   1. **Software libre**: licencia compatible con GPL-3.0-or-later, comprobada en cada librería y en los pesos de cada modelo.
   2. **Gratuito y local primero**: el flujo principal no exige cuentas ni claves. Un servicio externo opcional puede fallar sin romper la app.
   3. **Instalable por una persona no técnica** en Windows, macOS y Linux; cuenta el coste de las dependencias pesadas.
   4. **Simplicidad**: lo más simple que cumpla el alcance.
   5. **Riesgos legales** (YouTube, letras con copyright) y cómo mitigarlos.
4. Escribe `docs/adr/NNNN-titulo-en-kebab.md` con `docs/adr/0000-plantilla.md` y numeración correlativa. Actualiza `docs/arquitectura.md` si cambia la visión general.

Si hace falta una prueba de concepto, va en `docs/spikes/`. Alcance y prioridades son del usuario: pregunta `Para: usuario`.

## Desglosar
Crea tareas en `docs/tareas/` (formato en `docs/02-flujo-de-agentes.md`): pequeñas, verificables, ordenadas por dependencia y con enlaces a sus ADR y specs. Indica las pruebas de feedback mínimas según `docs/pruebas.md`; lo que exija hardware real o juicio visual va a la guía manual. Añádelas al backlog de la versión.
