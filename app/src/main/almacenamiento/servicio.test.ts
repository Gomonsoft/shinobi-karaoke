import { existsSync } from 'node:fs'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProcesoAlmacenamientoIpc } from '../../shared'
import {
  ID_A,
  ID_B,
  exportarA,
  importarEsperando,
  leerCancionDeDisco,
  montarEquipo,
  sembrarCancion,
  type Equipo
} from '../copias/montajeDePrueba'
import { flush } from '../persistencia'
import type { ejecutar } from '../trabajos/worker'
import { ServicioAlmacenamiento, type DependenciasAlmacenamiento } from './servicio'

type Archivos = { archivos: { entrada: string; salida: string }[] }

let e: Equipo
let eventos: ProcesoAlmacenamientoIpc[]
let voces: string[]

/** Doble del worker: escribe un «Opus» reconocible por cada archivo. */
const comprimir = vi.fn(async (_c: string, args: unknown) => {
  const { archivos } = args as Archivos
  for (const a of archivos) await writeFile(a.salida, `opus de ${a.entrada.split(/[\\/]/).pop()}`)
  return { bytes: archivos.length * 10 }
})

function crear(extra: Partial<DependenciasAlmacenamiento> = {}): ServicioAlmacenamiento {
  return new ServicioAlmacenamiento({
    dirBiblioteca: e.biblio,
    biblioteca: e.biblioteca,
    ejecutar: comprimir as unknown as typeof ejecutar,
    ocupada: () => false,
    hayCopias: () => false,
    duranteCambio: (_id, cambiar) => cambiar(),
    alCambiarVoz: async (id) => void voces.push(id),
    libreBytes: () => Promise.resolve(10_000_000_000),
    emitir: (p) => eventos.push(p),
    ...extra
  })
}
const fin = async (s: ServicioAlmacenamiento): Promise<ProcesoAlmacenamientoIpc> => {
  await s.liberar()
  await vi.waitFor(() => expect(s.hayEnCurso()).toBe(false), 5000)
  return eventos.at(-1)!
}
const audios = async (id: string): Promise<string[]> => [
  ...(await readdir(join(e.biblio, id, 'fuente'))),
  ...(await readdir(join(e.biblio, id, 'pistas')))
]
const EN_FLAC = ['mezcla.flac', 'instrumental.flac', 'voz.flac']
const EN_OPUS = ['mezcla.opus', 'instrumental.opus', 'voz.opus']

beforeEach(async () => {
  eventos = []
  voces = []
  comprimir.mockClear()
  e = await montarEquipo()
  await sembrarCancion(e.biblio, ID_A, { titulo: 'Luna de papel' })
  await sembrarCancion(e.biblio, ID_B, { titulo: 'Río imaginario', conPistas: false })
  await e.biblioteca.escanear()
})
afterEach(() => e.limpiar())

describe('ServicioAlmacenamiento', () => {
  it('convierte toda la biblioteca, conserva la letra y borra los FLAC', async () => {
    const letra = (await leerCancionDeDisco(e.biblio, ID_A)).letra
    const s = crear()
    expect(await s.estado()).toMatchObject({ canciones: 2, convertibles: 2, proceso: null })
    const p = await fin(s)
    await flush()
    expect(p).toMatchObject({ estado: 'terminado', hechas: 2, total: 2, omitidas: [] })
    expect(await audios(ID_A)).toEqual(EN_OPUS)
    expect(await audios(ID_B)).toEqual(['mezcla.opus'])
    const c = await leerCancionDeDisco(e.biblio, ID_A)
    expect(c.fuente.mezcla).toBe('fuente/mezcla.opus')
    expect(c.pistas).toMatchObject({
      voz: 'pistas/voz.opus',
      instrumental: 'pistas/instrumental.opus'
    })
    expect(c.letra).toEqual(letra)
    expect(e.biblioteca.obtenerResumen(ID_A)?.danada).toBe(false)
    expect(e.biblioteca.rutaVozSeparada(ID_A)).toBe('pistas/voz.opus')
    expect(voces).toEqual([ID_A])
    expect(await s.estado()).toMatchObject({ convertibles: 0, bytesConvertibles: 0 })
  })

  it('si una falla, queda como estaba y sigue con las demás', async () => {
    comprimir.mockRejectedValueOnce({ codigo: 'ERROR_INTERNO', mensaje: '', reintentable: false })
    const p = await fin(crear())
    expect(p.estado).toBe('terminado')
    expect(p.omitidas).toHaveLength(1)
    expect(p.omitidas[0]!.motivo).toBe('error')
    const estados = await Promise.all([audios(ID_A), audios(ID_B)])
    expect(estados.filter((a) => a.includes('mezcla.flac'))).toHaveLength(1)
    expect(estados.flat().filter((n) => n.endsWith('.tmp'))).toEqual([])
  })

  it('sin espacio para la siguiente se para sin tocar nada', async () => {
    const p = await fin(crear({ libreBytes: () => Promise.resolve(1000) }))
    expect(p.estado).toBe('espacio')
    expect(comprimir).not.toHaveBeenCalled()
    expect(await audios(ID_A)).toEqual(EN_FLAC)
  })

  it('una canción en uso se deja para el final y, si sigue en uso, no se toca', async () => {
    const p = await fin(crear({ ocupada: (id) => id === ID_A }))
    expect(p).toMatchObject({
      estado: 'terminado',
      omitidas: [{ titulo: 'Luna de papel', motivo: 'en_uso' }]
    })
    expect(await audios(ID_A)).toEqual(EN_FLAC)
    expect(await audios(ID_B)).toEqual(['mezcla.opus'])
  })

  it('si pasa a estar en uso mientras se convierte, no se sustituye', async () => {
    let convirtiendo = false
    comprimir.mockImplementation(async (_c, args) => {
      convirtiendo = true
      const { archivos } = args as Archivos
      for (const a of archivos) await writeFile(a.salida, 'x')
      return { bytes: 10 }
    })
    const p = await fin(crear({ ocupada: () => convirtiendo }))
    expect(p.omitidas).toHaveLength(2)
    expect(await audios(ID_A)).toEqual(EN_FLAC)
  })

  it('detener deja entera la canción en curso y se puede continuar', async () => {
    comprimir.mockImplementationOnce(
      ((_c: string, _a: unknown, o: { señal: AbortSignal }) =>
        new Promise((_r, rechazar) =>
          o.señal.addEventListener('abort', () => rechazar(new Error('abortado')))
        )) as never
    )
    const s = crear()
    await s.liberar()
    await vi.waitFor(() => expect(comprimir).toHaveBeenCalled())
    await s.detener()
    expect(eventos.at(-1)!.estado).toBe('detenido')
    expect(await audios(ID_A)).toEqual(EN_FLAC)
  })

  it('al arrancar limpia los restos de un cierre a mitad en los dos sentidos', async () => {
    const pistas = join(e.biblio, ID_A, 'pistas')
    // Cierre antes de escribir cancion.json: manda el FLAC.
    await writeFile(join(pistas, 'voz.opus'), 'a medias')
    await writeFile(join(pistas, 'voz.opus.tmp'), 'a medias')
    await crear().limpiarAlArrancar()
    expect(await audios(ID_A)).toEqual(EN_FLAC)
    // Cierre después: manda el Opus y sobra el FLAC.
    await fin(crear())
    await writeFile(join(pistas, 'voz.flac'), 'resto')
    await crear().limpiarAlArrancar()
    expect(existsSync(join(pistas, 'voz.flac'))).toBe(false)
    expect(existsSync(join(pistas, 'voz.opus'))).toBe(true)
  })

  it('un cancion.json anterior a la conversión encuentra el audio en Opus', async () => {
    const ruta = join(e.biblio, ID_A, 'cancion.json')
    const antes = await readFile(ruta)
    await fin(crear())
    await flush()
    await writeFile(ruta, antes)
    await e.biblioteca.escanear()
    expect(e.biblioteca.obtenerResumen(ID_A)?.danada).toBe(false)
    expect(e.biblioteca.obtener(ID_A)?.pistas?.voz).toBe('pistas/voz.opus')
  })

  it('un paquete con Opus va y vuelve; con FLAC sigue siendo de la versión 1', async () => {
    const { PaqueteLector } = await import('../copias/zip')
    const version = async (ruta: string): Promise<number> => {
      const lector = await PaqueteLector.abrir(ruta)
      const m = JSON.parse((await lector.leerBuffer('manifiesto.json', 1e6)).toString()) as {
        version_formato: number
      }
      lector.cerrar()
      return m.version_formato
    }
    const antes = await exportarA(e, { tipo: 'biblioteca', conAudio: true })
    expect(await version(antes.ruta)).toBe(1)
    await fin(crear())
    const { ruta } = await exportarA(e, { tipo: 'canciones', ids: [ID_A], conAudio: true })
    expect(await version(ruta)).toBe(2)
    const otro = await montarEquipo()
    try {
      otro.elegirAbrir.ruta = ruta
      const origen = await otro.copias.elegirOrigen()
      await importarEsperando(otro, {
        origenId: origen!.origenId,
        conflictos: 'omitir',
        ajustes: false
      })
      expect(await readdir(join(otro.biblio, ID_A, 'pistas'))).toEqual([
        'instrumental.opus',
        'voz.opus'
      ])
      expect(otro.biblioteca.obtenerResumen(ID_A)?.danada).toBe(false)
      expect(otro.biblioteca.obtener(ID_A)?.fuente.mezcla).toBe('fuente/mezcla.opus')
    } finally {
      await otro.limpiar()
    }
  })
})
