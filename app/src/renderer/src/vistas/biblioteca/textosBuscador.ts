import type { AgruparBiblioteca } from '@shared/config'

const canciones = (n: number): string => (n === 1 ? '1 canción' : `${String(n)} canciones`)

/** Textos del buscador, la segunda fila y «En la letra» (docs/ux/02 · propuesta 045, literales). */
export const BUS = {
  campo: 'Buscar título, artista, álbum o letra',
  recuento: (v: number, n: number) => `${String(v)} de ${String(n)}`,
  recuentoAria: (v: number, n: number) => `${String(v)} de ${canciones(n)}`,
  vaciar: 'Vaciar el buscador',
  pantallaCorta: 'Otra pantalla…',
  pendientes: (n: number) => `Pendientes de ti: ${String(n)}`,
  agrupar: (texto: string, ninguno: boolean) => (ninguno ? texto : `Agrupar: ${texto}`),
  agruparMenu: 'Agrupar por',
  letraTitulo: (n: number) => `En la letra · ${canciones(n)}`,
  letraSolo: (texto: string) => `Ningún título, artista o álbum coincide con «${texto}».`,
  letraTodas: (n: number) => `Mostrar las ${String(n)}`,
  letraAnuncio: (recuento: string, n: number) => `${recuento} · ${String(n)} más en la letra`
} as const

export const AGRUPACIONES: { valor: AgruparBiblioteca; etiqueta: string }[] = [
  { valor: 'ninguno', etiqueta: 'Sin agrupar' },
  { valor: 'artista', etiqueta: 'Artista' },
  { valor: 'album', etiqueta: 'Álbum' },
  { valor: 'fecha', etiqueta: 'Fecha de añadido' }
]
