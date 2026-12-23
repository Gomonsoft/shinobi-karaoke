import { rename, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import {
  NOMBRES_AUDIO,
  extensionDe,
  rutasDeAudio,
  type Audio,
  type Cancion,
  type EstadoAlmacenamientoIpc,
  type ProcesoAlmacenamientoIpc
} from '../../shared'
import type { CambioCancion } from '../biblioteca/operaciones'
import type { ejecutar } from '../trabajos/worker'

/** Opus a 160 kbps: 20 bytes por milisegundo y pista. */
const BYTES_POR_MS = 20
/** Espacio que se deja siempre libre al convertir. */
const MARGEN_BYTES = 50_000_000
const ESPERA_COPIAS_MS = 1000

const resultadoSchema = z.object({ bytes: z.number().int().positive() })

export interface DependenciasAlmacenamiento {
  dirBiblioteca: string
  biblioteca: {
    listar(): readonly { id: string }[]
    obtener(id: string): Cancion | null
    actualizar(id: string, cambio: CambioCancion): Promise<unknown>
  }
  ejecutar: typeof ejecutar
  /** Tiene trabajos, se está exportando o está sonando: no se toca. */
  ocupada(id: string): boolean
  /** Hay una copia de seguridad o un paquete en curso: se espera a que termine. */
  hayCopias(): boolean
  /** Sustituye las pistas sin lecturas de picos a la vez. */
  duranteCambio(id: string, cambiar: () => Promise<void>): Promise<void>
  /** La forma de onda es de la voz anterior: se vuelve a generar. */
  alCambiarVoz(id: string): Promise<void>
  libreBytes(): Promise<number | null>
  emitir(estado: ProcesoAlmacenamientoIpc): void
  registrar?(nivel: 'info' | 'aviso' | 'error', mensaje: string): void
}

interface Pendiente {
  audio: Audio
  flac: string
  opus: string
  bytes: number
}

const conOpus = (ruta: string): string => ruta.replace(/\.flac$/, '.opus')

/** Espacio de la biblioteca y «Liberar espacio»: pasa los FLAC a Opus canción a canción (ADR 0032). */
export class ServicioAlmacenamiento {
  private proceso: ProcesoAlmacenamientoIpc | null = null
  private control: AbortController | null = null
  private fin: Promise<void> = Promise.resolve()

  constructor(private readonly deps: DependenciasAlmacenamiento) {}

  hayEnCurso(): boolean {
    return this.control !== null
  }

  async estado(): Promise<EstadoAlmacenamientoIpc> {
    let bytes = 0
    let convertibles = 0
    let bytesConvertibles = 0
    let bytesDespues = 0
    let duracionMs = 0
    const ids = this.deps.biblioteca.listar().map((c) => c.id)
    for (const id of ids) {
      const c = this.deps.biblioteca.obtener(id)
      if (!c) continue
      for (const audio of NOMBRES_AUDIO) bytes += (await this.tamano(id, rutaDe(c, audio))) ?? 0
      const pendientes = await this.pendientes(id, c)
      if (pendientes.length === 0) continue
      convertibles++
      duracionMs += c.metadatos.duracion_ms
      for (const p of pendientes) {
        bytesConvertibles += p.bytes
        bytesDespues += Math.min(p.bytes, c.metadatos.duracion_ms * BYTES_POR_MS)
      }
    }
    return {
      canciones: ids.length,
      bytes,
      convertibles,
      bytesConvertibles,
      bytesDespues: Math.round(bytesDespues),
      duracionMs,
      libreBytes: await this.deps.libreBytes(),
      proceso: this.proceso
    }
  }

  /** Empieza (o continúa) la conversión. Con una en curso no hace nada. */
  async liberar(): Promise<void> {
    if (this.control) return
    const control = new AbortController()
    this.control = control
    this.proceso = {
      estado: 'en_curso',
      hechas: 0,
      total: 0,
      titulo: '',
      liberados: 0,
      omitidas: []
    }
    this.fin = this.convertirTodas(control.signal)
      .catch((e: unknown) => {
        this.deps.registrar?.('error', `liberar espacio: ${String(e)}`)
        return 'error' as const
      })
      .then((estado) => {
        this.control = null
        this.publicar({ estado, titulo: '' })
      })
  }

  /** Para tras dejar entera la canción en curso (en FLAC o en Opus). */
  async detener(): Promise<void> {
    this.control?.abort()
    await this.fin
  }

  /**
   * Restos de una conversión cortada por un cierre: temporales y el formato que `cancion.json` ya no usa.
   * Solo se borra un audio si el que está en uso existe.
   */
  async limpiarAlArrancar(): Promise<void> {
    for (const { id } of this.deps.biblioteca.listar()) {
      const c = this.deps.biblioteca.obtener(id)
      if (!c) continue
      for (const audio of NOMBRES_AUDIO) {
        const enUso = rutaDe(c, audio)
        const [flac, opus] = [rutasDeAudio(audio)[0]!, conOpus(rutasDeAudio(audio)[0]!)]
        await this.borrar(id, `${opus}.tmp`)
        const sobra = enUso === flac ? opus : enUso === opus ? flac : null
        if (sobra && (await this.tamano(id, enUso)) && (await this.tamano(id, sobra)) !== null) {
          await this.borrar(id, sobra)
        }
      }
    }
  }

  private async convertirTodas(señal: AbortSignal): Promise<'terminado' | 'detenido' | 'espacio'> {
    const cola: { id: string; aplazada: boolean }[] = []
    for (const { id } of this.deps.biblioteca.listar()) {
      const c = this.deps.biblioteca.obtener(id)
      if (c && (await this.pendientes(id, c)).length > 0) cola.push({ id, aplazada: false })
    }
    this.publicar({ total: cola.length })
    for (let turno = cola.shift(); turno; turno = cola.shift()) {
      const { id, aplazada } = turno
      while (this.deps.hayCopias() && !señal.aborted) {
        await new Promise((r) => setTimeout(r, ESPERA_COPIAS_MS))
      }
      if (señal.aborted) return 'detenido'
      const c = this.deps.biblioteca.obtener(id)
      const pendientes = c ? await this.pendientes(id, c) : []
      if (!c || pendientes.length === 0) {
        this.avanzar()
        continue
      }
      const { titulo } = c.metadatos
      if (this.deps.ocupada(id)) {
        // En uso: al final de la cola una vez; si sigue en uso, se queda como está.
        if (aplazada) this.avanzar({ titulo, motivo: 'en_uso' })
        else cola.push({ id, aplazada: true })
        continue
      }
      this.publicar({ titulo })
      const necesario = pendientes.length * c.metadatos.duracion_ms * BYTES_POR_MS
      const libre = await this.deps.libreBytes()
      if (libre !== null && libre < necesario + MARGEN_BYTES) return 'espacio'
      try {
        const r = await this.convertir(id, pendientes, señal)
        if (r === 'ocupada') {
          if (aplazada) this.avanzar({ titulo, motivo: 'en_uso' })
          else cola.push({ id, aplazada: true })
        } else this.avanzar()
      } catch (e) {
        if (señal.aborted) return 'detenido'
        const codigo = (e as { codigo?: unknown } | null)?.codigo
        if (codigo === 'SIN_ESPACIO') return 'espacio'
        this.deps.registrar?.('aviso', `liberar espacio, ${id}: ${String(codigo ?? e)}`)
        this.avanzar({ titulo, motivo: 'error' })
      }
    }
    return 'terminado'
  }

  /** Convierte y verifica antes de tocar nada; el FLAC se borra después de confirmar `cancion.json`. */
  private async convertir(
    id: string,
    pendientes: readonly Pendiente[],
    señal: AbortSignal
  ): Promise<'hecha' | 'ocupada'> {
    const temporales = pendientes.map((p) => this.ruta(id, `${p.opus}.tmp`))
    try {
      const bruto = await this.deps.ejecutar(
        'comprimir-audio',
        {
          archivos: pendientes.map((p, i) => ({
            entrada: this.ruta(id, p.flac),
            salida: temporales[i]!
          }))
        },
        { señal }
      )
      const { bytes } = resultadoSchema.parse(bruto)
      if (señal.aborted) throw new Error('Detenido.')
      if (this.deps.ocupada(id) || this.deps.hayCopias()) return 'ocupada'
      const cambiar = async (): Promise<void> => {
        const actual = this.deps.biblioteca.obtener(id)
        if (!actual) throw new Error('La canción ya no existe.')
        // Si algo cambió mientras se convertía (otra separación), lo convertido ya no vale.
        for (const p of pendientes) {
          if (rutaDe(actual, p.audio) !== p.flac || (await this.tamano(id, p.flac)) !== p.bytes) {
            throw new Error('El audio cambió durante la conversión.')
          }
        }
        for (const [i, p] of pendientes.entries()) {
          await rename(temporales[i]!, this.ruta(id, p.opus))
        }
        const nueva = (a: Audio): string =>
          pendientes.some((p) => p.audio === a) ? conOpus(rutaDe(actual, a)) : rutaDe(actual, a)
        await this.deps.biblioteca.actualizar(id, {
          fuente: { mezcla: nueva('mezcla') },
          ...(actual.pistas
            ? {
                pistas: {
                  ...actual.pistas,
                  voz: nueva('voz'),
                  instrumental: nueva('instrumental')
                }
              }
            : {})
        })
        // Un FLAC que Windows no deje borrar (abierto por otro programa) se limpia al arrancar.
        for (const p of pendientes) await this.borrar(id, p.flac)
      }
      await this.deps.duranteCambio(id, cambiar)
      const antes = pendientes.reduce((t, p) => t + p.bytes, 0)
      this.publicar({ liberados: (this.proceso?.liberados ?? 0) + Math.max(0, antes - bytes) })
      if (pendientes.some((p) => p.audio === 'voz')) {
        await this.deps.alCambiarVoz(id).catch(() => undefined)
      }
      return 'hecha'
    } finally {
      await Promise.all(temporales.map((t) => rm(t, { force: true }).catch(() => undefined)))
    }
  }

  /** Audios en FLAC de una canción cuya fuente ya está lista. */
  private async pendientes(id: string, c: Cancion): Promise<Pendiente[]> {
    if (c.pasos.fuente.estado !== 'completado' || c.metadatos.duracion_ms <= 0) return []
    const r: Pendiente[] = []
    for (const audio of NOMBRES_AUDIO) {
      if (audio !== 'mezcla' && !c.pistas) continue
      const flac = rutaDe(c, audio)
      if (extensionDe(flac) !== 'flac' || !rutasDeAudio(audio).includes(flac)) continue
      const bytes = await this.tamano(id, flac)
      if (bytes) r.push({ audio, flac, opus: conOpus(flac), bytes })
    }
    return r
  }

  private avanzar(omitida?: ProcesoAlmacenamientoIpc['omitidas'][number]): void {
    const p = this.proceso
    if (!p) return
    this.publicar({
      hechas: p.hechas + 1,
      ...(omitida ? { omitidas: [...p.omitidas, omitida] } : {})
    })
  }

  private publicar(cambio: Partial<ProcesoAlmacenamientoIpc>): void {
    if (!this.proceso) return
    this.proceso = { ...this.proceso, ...cambio }
    this.deps.emitir(this.proceso)
  }

  private ruta(id: string, relativa: string): string {
    return join(this.deps.dirBiblioteca, id, ...relativa.split('/'))
  }

  private tamano(id: string, relativa: string): Promise<number | null> {
    return stat(this.ruta(id, relativa)).then(
      (s) => (s.isFile() ? s.size : null),
      () => null
    )
  }

  private async borrar(id: string, relativa: string): Promise<void> {
    await rm(this.ruta(id, relativa), { force: true }).catch((e: unknown) =>
      this.deps.registrar?.('aviso', `no se pudo borrar ${relativa} de ${id}: ${String(e)}`)
    )
  }
}

function rutaDe(c: Cancion, audio: Audio): string {
  if (audio === 'mezcla') return c.fuente.mezcla
  return c.pistas?.[audio] ?? rutasDeAudio(audio)[0]!
}
