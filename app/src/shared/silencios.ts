import type { Espera } from './espera'
import {
  finEfectivo,
  tienePalabrasManuales,
  sinPalabras,
  type ElementoLetra,
  type Letra
} from './letra'

/**
 * Parámetros de «Ajustar los silencios» (ADR 0018 §6.1 y §6.4). Valores provisionales:
 * los definitivos salen de la calibración con canciones reales (tarea 0210).
 */
export const PARAMETROS_SILENCIOS = {
  /** Nivel de la canción: percentil del pico de bloque. */
  percentilReferencia: 0.95,
  /** Solo cuentan para el percentil los bloques por encima de este nivel. */
  pisoReferenciaDbfs: -60,
  /** Hay voz si el pico alcanza la referencia más esto (negativo, en dB). */
  umbralRelativoDb: -30,
  /** El umbral nunca baja de este nivel. */
  umbralMinimoDbfs: -60,
  /** Un silencio dura al menos esto. */
  silencioMinimoMs: 400,
  /** Ráfagas de voz más cortas se tratan como silencio (clics, restos). */
  vozMinimaMs: 50,
  /** fin = último bloque con voz + margen (cola, reverberación). */
  margenColaMs: 100,
  /** Una pausa así o más larga cierra la línea; una más corta se salta si después vuelve la voz (propuesta 043). */
  pausaInteriorMaxMs: 2000,
  /** Menos voz que esto tras una pausa es una respiración o un resto: no alarga la línea. */
  tramoMinimoMs: 300,
  /** La voz que empieza así de cerca del elemento siguiente es su entrada adelantada, no de esta línea. */
  guardaSiguienteMs: 250
} as const

export type ParametrosSilencios = { -readonly [K in keyof typeof PARAMETROS_SILENCIOS]: number }

export interface PicosVoz {
  pasoMs: number
  /** Pares [min, max] int16 por bloque. */
  pares: Int16Array
}

export interface VozDetectada {
  /** Tiempo de audio, semiabiertos [inicioMs, finMs). */
  intervalos: [number, number][]
  referenciaDbfs: number
  umbralDbfs: number
}

const ESCALA = 32768

const aDbfs = (amplitud: number): number => 20 * Math.log10(Math.max(amplitud, 1) / ESCALA)
const aAmplitud = (dbfs: number): number => ESCALA * Math.pow(10, dbfs / 20)

/** Detecta los intervalos con voz con aritmética entera sobre los bloques. */
export function detectarVoz(
  picos: PicosVoz,
  p: ParametrosSilencios = PARAMETROS_SILENCIOS
): VozDetectada {
  const { pasoMs, pares } = picos
  const bloques = pares.length >> 1
  const amplitudes = new Int32Array(bloques)
  const piso = Math.round(aAmplitud(p.pisoReferenciaDbfs))
  const histograma = new Uint32Array(ESCALA)
  let sobrePiso = 0
  for (let i = 0; i < bloques; i++) {
    const a = Math.max(Math.abs(pares[2 * i]!), Math.abs(pares[2 * i + 1]!))
    amplitudes[i] = a
    if (a >= piso) {
      histograma[Math.min(a, ESCALA - 1)]!++
      sobrePiso++
    }
  }
  const umbralMinimo = Math.round(aAmplitud(p.umbralMinimoDbfs))
  if (sobrePiso === 0) {
    return { intervalos: [], referenciaDbfs: p.pisoReferenciaDbfs, umbralDbfs: aDbfs(umbralMinimo) }
  }

  const rango = Math.max(1, Math.ceil(p.percentilReferencia * sobrePiso))
  let acumulado = 0
  let referencia = 0
  for (let a = 0; a < ESCALA; a++) {
    acumulado += histograma[a]!
    if (acumulado >= rango) {
      referencia = a
      break
    }
  }
  const umbral = Math.max(
    Math.round(referencia * Math.pow(10, p.umbralRelativoDb / 20)),
    umbralMinimo
  )

  const minimoBloques = Math.max(1, Math.ceil(p.vozMinimaMs / pasoMs))
  const intervalos: [number, number][] = []
  let i = 0
  while (i < bloques) {
    if (amplitudes[i]! < umbral) {
      i++
      continue
    }
    let j = i
    while (j < bloques && amplitudes[j]! >= umbral) j++
    if (j - i >= minimoBloques) intervalos.push([i * pasoMs, j * pasoMs])
    i = j
  }
  return { intervalos, referenciaDbfs: aDbfs(referencia), umbralDbfs: aDbfs(umbral) }
}

export interface CambioSilencio {
  id: string
  finAntes: number | null
  finDespues: number
  eraFijado: boolean
  /** Hasta el siguiente elemento con inicio; null en la última línea. */
  huecoMs: number | null
  /** El fin pasó por encima de una pausa interior (conviene escucharla). */
  trasPausa: boolean
}

export interface PropuestaSilencios {
  letra: Letra
  cambios: CambioSilencio[]
  lineasCambiadas: number
  /** Cambios sobre fines que ya estaban fijados a mano (para el aviso). */
  finesFijadosCambiados: number
  /** Huecos ≥ umbral de espera entre las líneas con un silencio detectado. */
  huecosLargos: number
  /** Ids de líneas sin voz en su ventana (no cambian). */
  sinVoz: string[]
  /** Espera con la casilla activada; null si no hay que cambiarla. */
  espera: Espera | null
}

export interface OpcionesAjuste {
  duracionMs: number
  /** Espera efectiva de la canción. */
  espera: Espera
  comodin?: 'puntos' | 'barra' | 'cuenta'
  p?: ParametrosSilencios
  /**
   * Solo estas líneas («Fin al final de la voz», feature 11): sin tocar la espera y, como las pide la
   * persona expresamente, también las que tienen palabras hechas a mano (se descartan al aplicar).
   */
  soloIds?: readonly string[]
  /**
   * Variante prudente de la preparación desatendida (ADR 0018, revisión 0.2.2; ADR 0025 §2): solo toca las
   * líneas con fin automático (`fin_ms: null`); un fin que traía la letra o que fijó alguien no cambia.
   */
  soloFinesAutomaticos?: boolean
  /** `false` no activa ningún indicador de la espera (la cuenta 3·2·1 por defecto): `espera` sale `null`. */
  activarComodin?: boolean
  /** Quién anota los fines que cambia: `silencios` (el editor) o `preparacion` (la preparación desatendida). */
  origenFin?: 'silencios' | 'preparacion'
}

/**
 * Fin de la voz de una línea en su ventana [a, b) (tiempo de audio), o null si no hay un silencio que la
 * cierre (ADR 0018 §6.1, revisión de la propuesta 043). La voz se agrupa en tramos separados por silencios
 * de al menos `silencioMinimoMs`; una pausa interior corta se salta si después vuelve voz de verdad.
 */
function buscarFinVoz(
  intervalos: readonly [number, number][],
  a: number,
  b: number,
  p: ParametrosSilencios
): { finMs: number; trasPausa: boolean } | null {
  const tramos: { ini: number; fin: number; voz: number }[] = []
  for (const [ini, fin] of intervalos) {
    if (fin <= a || ini >= b) continue
    const ultimo = tramos.at(-1)
    if (ultimo && ini - ultimo.fin < p.silencioMinimoMs) {
      ultimo.fin = fin
      ultimo.voz += fin - ini
    } else tramos.push({ ini, fin, voz: fin - ini })
  }
  if (tramos.length === 0) return null
  let k = 0
  for (; k + 1 < tramos.length; k++) {
    const siguiente = tramos[k + 1]!
    if (
      siguiente.ini - tramos[k]!.fin >= p.pausaInteriorMaxMs ||
      siguiente.voz < p.tramoMinimoMs ||
      siguiente.ini >= b - p.guardaSiguienteMs
    )
      break
  }
  const finMs = tramos[k]!.fin
  const finSilencio = tramos[k + 1]?.ini ?? b
  return finSilencio - finMs >= p.silencioMinimoMs ? { finMs, trasPausa: k > 0 } : null
}

function hayVoz(intervalos: readonly [number, number][], a: number, b: number): boolean {
  return intervalos.some(([ini, fin]) => fin > a && ini < b)
}

/** Propone nuevos fines para las líneas sin palabras hechas a mano (ADR 0018 §6.1; las importadas se descartan al aplicar). Pura: no muta la entrada. */
export function proponerAjusteSilencios(
  letra: Letra,
  voz: Pick<VozDetectada, 'intervalos'>,
  {
    duracionMs,
    espera,
    comodin = 'cuenta',
    p = PARAMETROS_SILENCIOS,
    soloIds,
    soloFinesAutomaticos = false,
    activarComodin = true,
    origenFin = 'silencios'
  }: OpcionesAjuste
): PropuestaSilencios {
  const offset = letra.offset_ms
  const lineas: ElementoLetra[] = letra.lineas.map((e) => ({ ...e }))
  const cambios: CambioSilencio[] = []
  const sinVoz: string[] = []
  let finesFijadosCambiados = 0
  let huecosLargos = 0

  lineas.forEach((el, i) => {
    if (el.tipo !== 'linea' || el.inicio_ms === null) return
    if (soloIds ? !soloIds.includes(el.id) : tienePalabrasManuales(el)) return
    if (soloFinesAutomaticos && el.fin_ms !== null) return
    const inicio = el.inicio_ms
    const siguiente = letra.lineas.slice(i + 1).find((e) => e.inicio_ms !== null)
    const limiteLetra = siguiente ? siguiente.inicio_ms! : duracionMs - offset

    const a = inicio + offset
    const b = limiteLetra + offset
    const hallado = buscarFinVoz(voz.intervalos, a, b, p)
    if (hallado === null) {
      if (!hayVoz(voz.intervalos, a, b)) sinVoz.push(el.id)
      return
    }
    const fin = Math.max(
      inicio + 1,
      Math.min(Math.round(hallado.finMs + p.margenColaMs - offset), limiteLetra)
    )
    if (fin > limiteLetra) return
    const huecoMs = siguiente ? limiteLetra - fin : null
    if (huecoMs !== null && huecoMs >= espera.umbral_ms) huecosLargos++

    if (fin === finEfectivo(letra, el.id, duracionMs)) return
    const eraFijado = el.fin_ms !== null
    if (eraFijado) finesFijadosCambiados++
    cambios.push({
      id: el.id,
      finAntes: el.fin_ms,
      finDespues: fin,
      eraFijado,
      huecoMs,
      trasPausa: hallado.trasPausa
    })
    lineas[i] = { ...sinPalabras(el), fin_ms: fin, origen_fin: origenFin }
  })

  return {
    letra: { ...letra, lineas },
    cambios,
    lineasCambiadas: cambios.length,
    finesFijadosCambiados,
    huecosLargos,
    sinVoz,
    espera:
      !soloIds && activarComodin && huecosLargos > 0 && !espera[comodin]
        ? { ...espera, [comodin]: true }
        : null
  }
}
