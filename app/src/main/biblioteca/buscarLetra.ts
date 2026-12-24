import {
  buscarTramo,
  consultaDeLetra,
  indexarVerso,
  type Cancion,
  type VersoIndexado
} from '../../shared'
import type { CoincidenciaLetraIpc } from '../../shared/ipc'

/** Versos ya normalizados de cada canción: se rehacen solos cuando la canción cambia de objeto. */
const indices = new WeakMap<Cancion, { texto: string; verso: VersoIndexado }[]>()

function versosDe(cancion: Cancion): { texto: string; verso: VersoIndexado }[] {
  let versos = indices.get(cancion)
  if (!versos) {
    versos = (cancion.letra?.lineas ?? [])
      .filter((l) => l.tipo === 'linea' && l.texto !== '')
      .map((l) => ({ texto: l.texto, verso: indexarVerso(l.texto) }))
    indices.set(cancion, versos)
  }
  return versos
}

/** Canciones cuya letra contiene `texto` seguido en un verso, con el primer verso que coincide. */
export function buscarEnLetras(
  canciones: Iterable<[string, Cancion]>,
  texto: string
): CoincidenciaLetraIpc[] {
  const consulta = consultaDeLetra(texto)
  if (consulta === null) return []
  const salida: CoincidenciaLetraIpc[] = []
  for (const [id, cancion] of canciones) {
    for (const v of versosDe(cancion)) {
      const tramo = buscarTramo(v.verso, consulta)
      if (!tramo) continue
      salida.push({ id, verso: v.texto, ...tramo })
      break
    }
  }
  return salida
}
