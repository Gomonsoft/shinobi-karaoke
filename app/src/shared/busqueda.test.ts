import { describe, expect, it } from 'vitest'
import { buscarTramo, consultaDeLetra, indexarVerso } from './busqueda'

const hallar = (verso: string, texto: string): string | null => {
  const q = consultaDeLetra(texto)
  const t = q && buscarTramo(indexarVerso(verso), q)
  return t ? verso.slice(t.desde, t.hasta) : null
}

describe('búsqueda en un verso', () => {
  it.each([
    ['¿Dónde está, corazón?', 'donde esta corazon', 'Dónde está, corazón'],
    ['Cruza la LUNA de papel', 'luna de pa', 'LUNA de pa'],
    ["I don't know", 'DONT know', "don't know"],
    ['Un an\u0303o ma\u0301s', 'año mas', 'an\u0303o ma\u0301s'],
    ['🎤 canta, canta', 'canta canta', 'canta, canta'],
    ['enamorado', 'amor', null],
    ['la luna', 'luna la', null],
    ['no sé', 'no', null],
    ['nada', '¡¡¡', null]
  ])('%s ← %s', (verso, texto, esperado) => {
    expect(hallar(verso, texto)).toBe(esperado)
  })
})
