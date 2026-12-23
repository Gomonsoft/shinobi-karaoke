import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import { esRutaDeAudio, rutasDeAudio, type Audio, type Cancion } from '../../shared'

const existe = (ruta: string): Promise<boolean> =>
  stat(ruta).then(
    (s) => s.isFile(),
    () => false
  )

/** Ruta relativa del audio que hay en disco, o `null`. `preferida` gana si existe. */
export async function buscarAudio(
  carpeta: string,
  audio: Audio,
  preferida?: string
): Promise<string | null> {
  const rutas = rutasDeAudio(audio)
  for (const r of preferida && rutas.includes(preferida) ? [preferida, ...rutas] : rutas) {
    if (await existe(join(carpeta, ...r.split('/')))) return r
  }
  return null
}

/**
 * Corrige las rutas de audio que ya no existen si el mismo audio está en otro formato (un `.bak` anterior a
 * «Liberar espacio», ADR 0032). Sin cambios devuelve el mismo objeto.
 */
export async function ajustarAudios(carpeta: string, cancion: Cancion): Promise<Cancion> {
  // Una ruta que no es de la app (fuera de la carpeta, otro nombre) no se corrige: se trata como ausente.
  const actual = async (audio: Audio, ruta: string | undefined): Promise<string | null> =>
    ruta !== undefined && esRutaDeAudio(audio, ruta) ? buscarAudio(carpeta, audio, ruta) : null
  const mezcla = await actual('mezcla', cancion.fuente.mezcla)
  const voz = await actual('voz', cancion.pistas?.voz)
  const instrumental = await actual('instrumental', cancion.pistas?.instrumental)
  const igual =
    (mezcla ?? cancion.fuente.mezcla) === cancion.fuente.mezcla &&
    (voz ?? cancion.pistas?.voz) === cancion.pistas?.voz &&
    (instrumental ?? cancion.pistas?.instrumental) === cancion.pistas?.instrumental
  if (igual) return cancion
  return {
    ...cancion,
    fuente: { ...cancion.fuente, mezcla: mezcla ?? cancion.fuente.mezcla },
    pistas: cancion.pistas && {
      ...cancion.pistas,
      voz: voz ?? cancion.pistas.voz,
      instrumental: instrumental ?? cancion.pistas.instrumental
    }
  }
}
