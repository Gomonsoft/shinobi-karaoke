/** Reglas de búsqueda de la Biblioteca (docs/ux/02), comunes a main y al renderer. */

/** Minúsculas y sin tildes ni otras marcas diacríticas: "cancion" encuentra "Canción". */
export function normalizarBusqueda(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLocaleLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** Caracteres mínimos para buscar en la letra. */
export const MIN_BUSQUEDA_LETRA = 3
export const MAX_BUSQUEDA_LETRA = 200

/** Texto comparable de un verso y, por cada carácter, dónde empieza y acaba en el original. */
export interface VersoIndexado {
  plano: string
  desde: number[]
  hasta: number[]
}

/** Sin mayúsculas, tildes ni puntuación (los apóstrofos desaparecen: «don't» = «dont»). */
export function indexarVerso(texto: string): VersoIndexado {
  let plano = ''
  const desde: number[] = []
  const hasta: number[] = []
  let i = 0
  for (const simbolo of texto) {
    const fin = i + simbolo.length
    const base = simbolo.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase()
    // Una marca suelta (texto en NFD) pertenece a la letra anterior.
    if (base === '' && hasta.length > 0) hasta[hasta.length - 1] = fin
    for (const c of base) {
      if (/['’]/.test(c)) continue
      const util = /[\p{L}\p{N}]/u.test(c) ? c : ' '
      if (util === ' ' && (plano === '' || plano.endsWith(' '))) continue
      for (let k = 0; k < util.length; k++) {
        desde.push(i)
        hasta.push(fin)
      }
      plano += util
    }
    i = fin
  }
  return { plano, desde, hasta }
}

/** Consulta lista para buscar en la letra, o `null` si es demasiado corta. */
export function consultaDeLetra(texto: string): string | null {
  const q = indexarVerso(texto.slice(0, MAX_BUSQUEDA_LETRA)).plano.trim()
  return q.length >= MIN_BUSQUEDA_LETRA ? q : null
}

/** Tramo del original que coincide con `consulta`, empezando en principio de palabra; `null` si no está. */
export function buscarTramo(
  verso: VersoIndexado,
  consulta: string
): { desde: number; hasta: number } | null {
  const i = ` ${verso.plano}`.indexOf(` ${consulta}`)
  if (i < 0) return null
  return { desde: verso.desde[i]!, hasta: verso.hasta[i + consulta.length - 1]! }
}
