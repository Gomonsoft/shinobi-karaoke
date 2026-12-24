import { describe, expect, it } from 'vitest'
import { lista } from '../../shared/__fixtures__'
import type { Cancion } from '../../shared'
import { buscarEnLetras } from './buscarLetra'

const con = (...versos: string[]): Cancion => {
  const c = lista()
  const base = c.letra!.lineas.find((l) => l.tipo === 'linea')!
  return {
    ...c,
    letra: {
      ...c.letra!,
      lineas: versos.map((texto, i) => ({ ...base, id: `v${String(i)}`, texto }))
    }
  }
}

describe('buscarEnLetras', () => {
  it('da el primer verso de cada canción que coincide, y nada más de su letra', () => {
    const canciones: [string, Cancion][] = [
      ['a', con('Primero', 'Barco de papel', 'Barco de papel otra vez')],
      ['b', con('Otra cosa')],
      ['c', { ...lista(), letra: null }]
    ]
    expect(buscarEnLetras(canciones, 'barco DE')).toEqual([
      { id: 'a', verso: 'Barco de papel', desde: 0, hasta: 8 }
    ])
    expect(buscarEnLetras(canciones, 'ba')).toEqual([])
  })
})
