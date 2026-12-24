import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { _electron as electron, expect, test } from '@playwright/test'
import type { ApiShinobi } from '../src/shared/ipc'
import { sembrar } from '../src/main/biblioteca/semilla'
import { crearTemporal } from './temporales'

/** «Liberar espacio» (ADR 0032) con el worker real: la biblioteca pasa a Opus y sigue sonando. */
test('liberar espacio comprime la biblioteca y las canciones se siguen decodificando', async () => {
  test.setTimeout(180_000)
  const datos = crearTemporal('almacenamiento')
  await sembrar(datos)
  const app = await electron.launch({
    args: ['.'],
    cwd: process.cwd(),
    env: { ...process.env, SHINOBI_DATOS: datos, SHINOBI_SILENCIAR_AUDIO: '1' }
  })
  try {
    const v = await app.firstWindow()
    const tarjeta = v.getByRole('article', { name: /^Canción lista,/ })
    const id = (await tarjeta.getAttribute('data-tarjeta'))!
    const carpeta = join(datos, 'biblioteca', id)
    const leer = () => JSON.parse(readFileSync(join(carpeta, 'cancion.json'), 'utf8'))
    const antes = leer()
    const duraciones = () =>
      v.evaluate(async (cancionId) => {
        const contexto = new OfflineAudioContext(2, 1, 44100)
        const r: number[] = []
        for (const ruta of ['fuente/mezcla.flac', 'pistas/voz.flac', 'pistas/instrumental.flac']) {
          const b = await (await fetch(`shinobi-media://${cancionId}/${ruta}`)).arrayBuffer()
          r.push((await contexto.decodeAudioData(b)).duration)
        }
        return r
      }, id)
    const enFlac = await duraciones()

    await v.getByRole('button', { name: /^Ajustes/ }).click()
    const seccion = v.getByRole('group', { name: 'Almacenamiento' })
    await seccion.getByRole('button', { name: 'Liberar espacio…' }).click()
    await v
      .getByRole('dialog')
      .getByRole('button', { name: 'Liberar espacio', exact: true })
      .click()
    await expect(seccion.getByText(/^Listo: has liberado/)).toBeVisible({ timeout: 150_000 })
    await expect(seccion.getByText('Todo el audio ya está comprimido.')).toBeVisible()

    expect(existsSync(join(carpeta, 'fuente', 'mezcla.flac'))).toBe(false)
    expect(readdirSync(join(carpeta, 'pistas')).filter((n) => !n.startsWith('.'))).toEqual([
      'instrumental.opus',
      'voz.opus'
    ])
    const despues = leer()
    expect(despues.letra).toEqual(antes.letra)
    expect(despues.pistas.voz).toBe('pistas/voz.opus')

    // Chromium decodifica lo que sirve main y dura lo mismo que antes.
    for (const [i, d] of (await duraciones()).entries()) {
      expect(Math.abs(d - enFlac[i]!)).toBeLessThan(0.01)
    }
    const estado = await v.evaluate(() =>
      (globalThis as unknown as { shinobi: ApiShinobi }).shinobi.almacenamiento.estado()
    )
    expect(estado).toMatchObject({
      convertibles: 0,
      proceso: { estado: 'terminado', omitidas: [] }
    })
  } finally {
    await app.close()
  }
})
