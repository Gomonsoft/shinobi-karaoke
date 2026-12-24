import { createHash, randomUUID } from 'node:crypto'
import { lstat, readdir, realpath, rename, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { EstadoPicos, LecturaPicos, PeticionPicos } from '../../shared/ipc'
import type { ejecutar } from '../trabajos/worker'
import { conPicos, leerNivelBase, leerVentana, type NivelBase } from './formato'

const ID_SEGURO = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const ARCHIVO_PICOS = /^\.picos-voz-v\d+-[a-f0-9]{64}(?:\.[a-f0-9-]{36}\.tmp|\.bin)$/

interface Voz {
  ruta: string
  generacion: string
  cache: string
}

interface Trabajo {
  id: string
  generacion: string
  control: AbortController
  fin: Promise<void>
}

interface DependenciasPicos {
  dirBiblioteca: string
  /** Ruta de la voz relativa a la carpeta de la canción; `null` si no está separada. */
  rutaVoz(id: string): string | null
  ejecutar: typeof ejecutar
  /** Los picos de la canción acaban de quedar listos (letras:encaje, preparación…). */
  alListos?(id: string): void
}

/** La forma de onda es derivada. Su estado no se guarda en la canción. */
export class ServicioPicos {
  private activo: Trabajo | null = null
  private readonly cambios = new Map<string, number>()
  private readonly fallos = new Map<string, string>()
  private cerrado = false

  constructor(private readonly deps: DependenciasPicos) {}

  private bloqueado(id: string): boolean {
    return this.cerrado || this.cambios.has(id)
  }

  private generando(id: string, voz: Voz): boolean {
    return this.activo?.id === id && this.activo.generacion === voz.generacion
  }

  private async voz(id: string): Promise<Voz | null> {
    if (this.bloqueado(id) || !ID_SEGURO.test(id)) return null
    const relativa = this.deps.rutaVoz(id)
    if (!relativa) return null
    try {
      const biblioteca = await realpath(this.deps.dirBiblioteca)
      const ruta = join(biblioteca, id, ...relativa.split('/'))
      if ((await realpath(ruta)) !== ruta) return null
      const datos = await lstat(ruta, { bigint: true })
      if (!datos.isFile() || this.bloqueado(id)) return null
      const identidad = [datos.dev, datos.ino, datos.size, datos.mtimeNs, datos.ctimeNs]
      const generacion = createHash('sha256')
        .update(['v1', ...identidad].join(':'))
        .digest('hex')
      return { ruta, generacion, cache: join(dirname(ruta), `.picos-voz-v1-${generacion}.bin`) }
    } catch {
      return null
    }
  }

  async solicitar(id: string, reintentar = false): Promise<EstadoPicos> {
    const voz = await this.voz(id)
    if (!voz) return { estado: 'no_disponible' }
    if (this.generando(id, voz)) return { estado: 'generando' }
    const valida = await conPicos(voz.cache, async () => true)
    if (this.bloqueado(id)) return { estado: 'no_disponible' }
    const actual = await this.voz(id)
    if (!actual) return { estado: 'no_disponible' }
    if (actual.generacion !== voz.generacion) return { estado: 'generando' }
    if (valida) return { estado: 'lista', generacion: voz.generacion }
    if (reintentar || this.fallos.get(id) !== voz.generacion) this.fallos.delete(id)
    if (this.fallos.has(id)) return { estado: 'error' }
    // Una solicitud que espera turno se vuelve a intentar al sondear. Main no acumula colas.
    if (!this.activo) this.generar(id, voz)
    return { estado: 'generando' }
  }

  /** Nivel base de la caché si está lista (para el encaje en main); null si no. */
  async nivelBase(id: string): Promise<NivelBase | null> {
    const voz = await this.voz(id)
    if (!voz || this.generando(id, voz)) return null
    return leerNivelBase(voz.cache)
  }

  /**
   * Pide los picos al terminar la separación (ADR 0024 §2) como trabajo aparte: si hay otra
   * generación en curso espera a que acabe (una a la vez) y vuelve a pedir.
   */
  async generarTrasSeparar(id: string): Promise<void> {
    for (let intento = 0; intento < 20 && !this.cerrado; intento++) {
      const e = await this.solicitar(id, true)
      if (e.estado !== 'generando') return
      const activo = this.activo
      if (activo?.id === id) {
        await activo.fin
        return
      }
      if (!activo) return
      await activo.fin
    }
  }

  async leer(peticion: PeticionPicos): Promise<LecturaPicos | null> {
    const id = peticion.cancionId
    const voz = await this.voz(id)
    if (!voz || this.generando(id, voz)) return null
    const ventana = await conPicos(voz.cache, (archivo, formato) =>
      leerVentana(archivo, formato, peticion)
    )
    if (!ventana || (await this.voz(id))?.generacion !== voz.generacion) return null
    return { ...ventana, generacion: voz.generacion }
  }

  private generar(id: string, voz: Voz): void {
    const control = new AbortController()
    const fin = this.publicar(id, voz, control.signal).finally(() => {
      this.activo = null
    })
    this.activo = { id, generacion: voz.generacion, control, fin }
  }

  private async publicar(id: string, voz: Voz, señal: AbortSignal): Promise<void> {
    const temporal = voz.cache.replace(/\.bin$/, `.${randomUUID()}.tmp`)
    try {
      // La caché puede haberse publicado mientras otra solicitud comprobaba la huella.
      if (await conPicos(voz.cache, async () => true)) return
      if (señal.aborted || (await this.voz(id))?.generacion !== voz.generacion) return
      await this.deps.ejecutar('generar-picos', { entrada: voz.ruta, salida: temporal }, { señal })
      if (!(await conPicos(temporal, async () => true))) throw new Error('Caché de picos inválida.')
      if (señal.aborted || (await this.voz(id))?.generacion !== voz.generacion) return
      await rename(temporal, voz.cache)
      if (señal.aborted || (await this.voz(id))?.generacion !== voz.generacion) {
        await rm(voz.cache, { force: true })
        return
      }
      await this.limpiar(dirname(voz.ruta), voz.cache)
      this.deps.alListos?.(id)
    } catch {
      if (!señal.aborted && (await this.voz(id))?.generacion === voz.generacion) {
        this.fallos.set(id, voz.generacion)
      }
    } finally {
      await rm(temporal, { force: true }).catch(() => undefined)
    }
  }

  private async limpiar(carpeta: string, conservar?: string): Promise<void> {
    // Solo se borran nombres del formato derivado, nunca pistas de audio.
    if ((await realpath(carpeta).catch(() => null)) !== carpeta) return
    const archivos = await readdir(carpeta).catch(() => [])
    await Promise.all(
      archivos
        .filter((nombre) => ARCHIVO_PICOS.test(nombre))
        .map(async (nombre) => {
          const ruta = join(carpeta, nombre)
          if (ruta !== conservar) await rm(ruta, { force: true }).catch(() => undefined)
        })
    )
  }

  /** Suspende generación y lecturas mientras se sustituye la voz o se borra la canción. */
  async duranteCambio<T>(id: string, cambiar: () => Promise<T>): Promise<T> {
    const previa = await this.voz(id)
    this.cambios.set(id, (this.cambios.get(id) ?? 0) + 1)
    try {
      const activo = this.activo
      if (activo?.id === id) {
        activo.control.abort()
        await activo.fin
      }
      this.fallos.delete(id)
      if (previa) await this.limpiar(dirname(previa.ruta))
      return await cambiar()
    } finally {
      const restantes = (this.cambios.get(id) ?? 1) - 1
      if (restantes) this.cambios.set(id, restantes)
      else this.cambios.delete(id)
    }
  }

  async cerrar(): Promise<void> {
    this.cerrado = true
    const activo = this.activo
    activo?.control.abort()
    await activo?.fin
  }
}
