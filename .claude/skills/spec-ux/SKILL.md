---
name: spec-ux
description: Escribe o actualiza la spec de una vista de Shinobi Karaoke en docs/ux/. Úsala antes de implementar o cambiar cualquier interfaz, flujo, estado, texto visible o token visual.
---

# Spec de una vista

1. Lee la spec existente de la vista, `docs/ux/00-mapa-de-vistas.md`, `docs/ux/sistema-visual.md` y los ADR que la limiten. Reutiliza componentes y tokens.
2. Escribe o actualiza `docs/ux/NN-nombre-vista.md` con:
   - objetivo de la vista y tarea principal del usuario;
   - wireframe ASCII o Mermaid con la jerarquía;
   - interacciones y atajos de teclado;
   - estados: vacío, cargando/procesando, error, éxito y borrador;
   - textos exactos en español;
   - criterios de aceptación verificables.
3. Si cambian la navegación o los tokens, actualiza el mapa de vistas o el sistema visual.

## Principios
- **Simple**: solo los controles que pide el alcance de la versión.
- **Procesos largos**: progreso claro por pasos; se puede salir y volver, y la canción queda como borrador.
- **Nunca perder trabajo**: guardado automático y distinción clara entre «borrador» y «listo».
- **Probar al instante**: una canción lista se reproduce a pantalla completa con un clic desde la biblioteca.
- **Accesible**: contraste WCAG AA (sobre todo letra y fondo), todo con teclado y letra legible a distancia en el reproductor.
- **Identidad**: sobria, oscura, con acentos.

Tras implementarla, compara la app real con la spec, estado por estado.
