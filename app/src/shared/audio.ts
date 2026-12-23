/**
 * Nombres de los audios de una canción (ADR 0032). `cancion.json` guarda la ruta real de cada uno; el
 * renderer pide siempre el nombre lógico `.flac` y main sirve el archivo que haya.
 */
export const AUDIOS = {
  mezcla: ['flac', 'opus', 'webm', 'ogg', 'mp3', 'm4a'],
  voz: ['flac', 'opus'],
  instrumental: ['flac', 'opus']
} as const
export type Audio = keyof typeof AUDIOS
export const NOMBRES_AUDIO = Object.keys(AUDIOS) as Audio[]

const CARPETA: Record<Audio, string> = {
  mezcla: 'fuente',
  voz: 'pistas',
  instrumental: 'pistas'
}

export const MIME_AUDIO: Readonly<Record<string, string>> = {
  flac: 'audio/flac',
  opus: 'audio/ogg',
  ogg: 'audio/ogg',
  webm: 'audio/webm',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4'
}

/** Rutas admitidas de un audio, relativas a la carpeta de la canción; la primera es la lógica. */
export const rutasDeAudio = (audio: Audio): string[] =>
  AUDIOS[audio].map((ext) => `${CARPETA[audio]}/${audio}.${ext}`)

export const extensionDe = (ruta: string): string => ruta.slice(ruta.lastIndexOf('.') + 1)

export const esRutaDeAudio = (audio: Audio, ruta: string): boolean =>
  rutasDeAudio(audio).includes(ruta)

/** Las pistas acompañan a la fuente: solo una fuente sin pérdida se separa en FLAC. */
export const formatoDePistas = (mezcla: string): 'flac' | 'opus' =>
  extensionDe(mezcla) === 'flac' ? 'flac' : 'opus'
