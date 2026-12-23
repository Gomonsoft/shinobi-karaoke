import { createContext } from 'react'

/** Nodos de la barra de la app donde una vista puede pintar sus controles (portal). */
export interface HuecosBarra {
  centro: HTMLElement | null
  acciones: HTMLElement | null
}

/** `null`: no hay barra (pruebas de una vista suelta) y la vista pinta sus controles en su sitio. */
export const HuecosBarraContexto = createContext<HuecosBarra | null>(null)
