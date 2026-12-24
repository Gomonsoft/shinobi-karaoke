import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page
} from '@playwright/test'
import { sembrar } from '../src/main/biblioteca/semilla'
import { cancionSchema } from '../src/shared/cancion'
import { leerFixtureLetra } from '../src/shared/__fixtures__/letras'
import { TEXTO } from '../src/renderer/src/vistas/letra/textos'
import { TEXTO_ELEGIDA } from '../src/renderer/src/vistas/letra/textosElegida'
import { CC } from '../src/renderer/src/vistas/letra/textosComprobacion'
import { TEXTO_IMPORTAR, TEXTO_SUSTITUIR } from '../src/renderer/src/vistas/letra/textosPegar'
import {
  cerrar,
  idDe,
  lanzar as lanzarSeparacion,
  leerCancion,
  preparar,
  tarjeta
} from './fixtures/separacion'
import {
  DESFASE_CON_VOZ_MS,
  iniciarServidorLrclib,
  TITULOS,
  VOZ_SINTETICA,
  type ServidorLrclib
} from './fixtures/lrclib/servidor'
import { pulsosFlac } from '../src/main/biblioteca/flac'
import { crearTemporal } from './temporales'

/**
 * Letras sin red (0088, ADR 0005 Revisión 2026-11-05, ux/05): app compilada, LRCLIB sustituido por
 * un servidor HTTP local (`SHINOBI_LRCLIB_URL`, solo sin empaquetar) y letras siempre inventadas.
 * Empaquetada la variable se ignora: lo cubre `main/letras/lrclib.test.ts` (0081), no un E2E.
 */

const VERSION = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')).version
const USER_AGENT = `ShinobiKaraoke/${VERSION} (https://github.com/shinobi-karaoke/shinobi-karaoke)`
const idSemilla = (n: number): string => `5eed0000-0000-4000-8000-${String(n).padStart(12, '0')}`
/** «Borrador sin letra»: separada y sin letra (la semilla no tiene otro modo de llegar a la vista Letra). */
const SIN_LETRA = 5

// --- Preparación ---

interface Datos {
  datos: string
  /** Archivo que "elige" el diálogo de importar (`SHINOBI_DIALOGO_PRUEBAS`). */
  archivo: string
}

/** Semilla de desarrollo con la canción `n` retitulada (duración 215 s, álbum inventado). */
async function sembrarCon(
  nombre: string,
  n: number,
  titulo: string,
  artista = 'Artista inventado'
): Promise<Datos & { id: string }> {
  const datos = crearTemporal(nombre)
  await sembrar(datos)
  const id = idSemilla(n)
  const ruta = join(datos, 'biblioteca', id, 'cancion.json')
  const c = JSON.parse(readFileSync(ruta, 'utf8'))
  c.metadatos = { ...c.metadatos, titulo, artista, album: 'Álbum inventado', duracion_ms: 215_000 }
  writeFileSync(ruta, JSON.stringify(c, null, 2))
  return { datos, id, archivo: join(crearTemporal(`${nombre}-archivo`), 'letra.txt') }
}

/** Canción separada de 30 s cuya voz canta donde dice `VOZ_SINTETICA` (feature 4). */
async function sembrarConVoz(
  nombre: string,
  titulo: string,
  voz: Parameters<typeof pulsosFlac>[0] = VOZ_SINTETICA
): Promise<Datos & { id: string }> {
  const d = await sembrarCon(nombre, SIN_LETRA, titulo)
  const raiz = join(d.datos, 'biblioteca', d.id)
  const c = JSON.parse(readFileSync(join(raiz, 'cancion.json'), 'utf8'))
  c.metadatos.duracion_ms = 30_000
  writeFileSync(join(raiz, 'cancion.json'), JSON.stringify(c, null, 2))
  writeFileSync(join(raiz, 'pistas', 'voz.flac'), pulsosFlac(voz))
  return d
}

function lanzar(
  d: Datos,
  url: string,
  extra: Record<string, string> = {}
): Promise<ElectronApplication> {
  return electron.launch({
    args: ['.'],
    cwd: process.cwd(),
    env: {
      ...process.env,
      SHINOBI_DATOS: d.datos,
      SHINOBI_PAPELERA_PRUEBAS: join(d.datos, 'papelera'),
      SHINOBI_DIALOGO_PRUEBAS: d.archivo,
      SHINOBI_LRCLIB_URL: url,
      ...extra
    }
  })
}

/** Prueba con servidor falso y app; cierra todo siempre. */
async function conApp(
  d: Datos,
  prueba: (v: Page, srv: ServidorLrclib, app: ElectronApplication) => Promise<void>,
  url?: string
): Promise<void> {
  const srv = await iniciarServidorLrclib()
  const app = await lanzar(d, url ?? srv.url)
  try {
    await prueba(await app.firstWindow(), srv, app)
  } finally {
    // Si al cerrar queda trabajo en segundo plano (la preparación o una búsqueda automática de la
    // canción sembrada, según la carga), la app pregunta antes de salir y `app.close()` esperaría el
    // tiempo de la prueba entero: se confirma el cierre.
    const ventana = app.windows()[0]
    const cierre = app.close().catch(() => undefined)
    await ventana
      ?.getByRole('dialog')
      .getByRole('button', { name: 'Cerrar de todos modos' })
      .click({ timeout: 3000 })
      .catch(() => undefined)
    await cierre
    await srv.cerrar()
  }
}

/** Biblioteca → «Continuar» de la canción → vista Letra. */
async function abrirLetra(v: Page, titulo: string): Promise<void> {
  await tarjeta(v, titulo)
    .getByRole('button', { name: /^Continuar/ })
    .click()
  await expect(v.getByRole('heading', { level: 1, name: 'Letra' })).toBeVisible()
}

/** «‹ Biblioteca» de la cabecera de la canción. */
async function irABiblioteca(v: Page): Promise<void> {
  await v.getByRole('button', { name: 'Biblioteca', exact: true }).click()
  await expect(v.getByRole('heading', { level: 1, name: /Biblioteca/ })).toBeVisible()
}

const json = (d: Datos, id: string) => leerCancion(d.datos, id)
const lineasDe = (d: Datos, id: string) =>
  (json(d, id).letra.lineas as { tipo: string; texto: string }[]).filter((l) => l.tipo === 'linea')
const campoTitulo = (v: Page) => v.getByLabel(TEXTO.campoTitulo)
const campoArtista = (v: Page) => v.getByLabel(TEXTO.campoArtista)
const botonPegar = (v: Page) => v.getByRole('button', { name: TEXTO.pegar })
const botonImportar = (v: Page) => v.getByRole('button', { name: TEXTO.importar })
const usar = (v: Page) => v.getByRole('button', { name: TEXTO.usar })

/** Busca de nuevo con otro título (y artista) desde la vista A. */
async function buscarOtro(v: Page, titulo: string, artista = 'Artista inventado'): Promise<void> {
  await campoTitulo(v).fill(titulo)
  await campoArtista(v).fill(artista)
  await v.getByRole('button', { name: TEXTO.buscar, exact: true }).click()
}

test.describe('letras con el doble local de LRCLIB', () => {
  test.describe.configure({ timeout: 60_000 })

  test('recorrido feliz: importar, buscar mientras separa, elegir y conservar la letra', async () => {
    const env = preparar('letras-feliz', { segundos: 8, pasos: 16 })
    const srv = await iniciarServidorLrclib()
    const app = await lanzarSeparacion(env, { SHINOBI_LRCLIB_URL: srv.url })
    try {
      const v = await app.firstWindow()
      // Importar con título y artista para que la búsqueda use `get` (y la duración del WAV).
      await v.getByRole('button', { name: 'Añadir canción' }).first().click()
      await v.getByRole('button', { name: 'Elegir archivos…' }).click()
      await expect(v.getByRole('heading', { name: 'Revisa los datos de la canción' })).toBeVisible({
        timeout: 30_000
      })
      await v.getByLabel('Título').fill(TITULOS.completa)
      await v.getByLabel('Artista').fill('Artista inventado')
      await v.getByRole('button', { name: 'Continuar' }).click()

      // Con la preparación automática (feature 5, spec 04) la búsqueda ya se lanzó al añadir la
      // canción: «Buscar la letra mientras tanto» es ahora «Ver la letra».
      await v.getByRole('button', { name: 'Ver la letra' }).click({ timeout: 30_000 })
      // La búsqueda ya se hizo sola: tres resultados; el de sincronía por palabra va primero pero
      // se muestra «por línea» (ya no se importan palabras, 0149).
      const opciones = v.getByRole('option')
      await expect(opciones).toHaveCount(3)
      await expect(opciones.nth(0)).toContainText(TEXTO.sync.linea)
      await expect(opciones.nth(1)).toContainText(TEXTO.sync.linea)
      await expect(opciones.nth(2)).toContainText(TEXTO.sync.texto)
      await expect(opciones.nth(0)).toContainText('5 s más larga que tu audio')
      await expect(opciones.nth(1)).toContainText(TEXTO.durIgual)
      await expect(opciones.nth(2)).toContainText(TEXTO.durMuyDif)
      // Feature 4: con la separación en curso, los candidatos con tiempos esperan a la voz; el de
      // solo texto no se comprueba.
      await expect(opciones.nth(0)).toContainText(CC.pendiente)
      await expect(opciones.nth(1)).toContainText(CC.pendiente)
      await expect(opciones.nth(2)).not.toContainText(CC.pendiente)

      const previa = v.getByRole('region', { name: TEXTO.vistaPrevia })
      await expect(previa).toContainText('Barcos de papel navegan')
      await v.getByRole('listbox').press('ArrowDown')
      await expect(previa).toContainText('Luciérnagas sobre el tejado')
      await v.getByRole('listbox').press('ArrowUp')
      await expect(previa).toContainText('Barcos de papel navegan')

      // Registro del doble: duración del WAV de prueba (15 s), cabeceras y turnos.
      const get = srv.peticiones.find((p) => p.ruta === '/api/get')
      expect(get?.parametros).toMatchObject({
        track_name: TITULOS.completa,
        artist_name: 'Artista inventado',
        duration: '15'
      })
      expect(srv.peticiones.length).toBeGreaterThan(0)
      for (const p of srv.peticiones) {
        expect(p.userAgent).toBe(USER_AGENT)
        expect(p.cookie).toBeUndefined()
      }
      expect(srv.maxSimultaneas).toBe(1)

      await usar(v).click()
      await expect(
        v.getByText('Letra actual · de LRCLIB · sincronizada por línea · 2 líneas')
      ).toBeVisible()
      await expect(
        v.getByRole('button', { name: 'Paso 3, Letra, completado, paso actual' })
      ).toHaveAttribute('aria-current', 'step')
      await expect(v.getByRole('button', { name: /^Paso 4, Editor, pendiente/ })).toBeEnabled()
      await v.getByRole('button', { name: /^Paso 2, Separación/ }).click()
      await expect(v.getByRole('button', { name: /^Paso 3, Letra, completado/ })).toBeVisible()

      const id = idDe(env.datos, TITULOS.completa)
      await expect
        .poll(() => leerCancion(env.datos, id).pasos.separacion.estado, { timeout: 45_000 })
        .toBe('completado')
      const c = leerCancion(env.datos, id)
      expect(cancionSchema.safeParse(c).success).toBe(true)
      expect(c.letra).toMatchObject({ origen: 'lrclib', lrclib_id: 9002 })
      expect(c.letra.lineas[0].palabras).toBeNull()
      expect(c.pasos.letra.estado).toBe('completado')
      // La separación terminada no se llevó la letra por delante.
      await v.getByRole('button', { name: /^Paso 3, Letra/ }).click()
      await expect(
        v.getByText('Letra actual · de LRCLIB · sincronizada por línea · 2 líneas')
      ).toBeVisible()

      // El cliente declara su URL base en `app.log`; nada va a lrclib.net.
      const log = readFileSync(join(env.datos, 'registros', 'app.log'), 'utf8')
      expect(log).toContain(`[lrclib] URL base: ${srv.url}`)
      expect(log).not.toContain('lrclib.net')
    } finally {
      await cerrar(app)
      await srv.cerrar()
    }
  })

  test('editar título y artista, buscar con Intro, guardarlos y abrir el enlace de LRCLIB', async () => {
    const d = await sembrarCon('letras-editar', SIN_LETRA, TITULOS.inexistente)
    await conApp(d, async (v, srv, app) => {
      await abrirLetra(v, TITULOS.inexistente)
      // No encontrada: el foco va a Título.
      await expect(v.getByText(TEXTO.error.LETRA_NO_ENCONTRADA.titulo)).toBeVisible()
      await expect(campoTitulo(v)).toBeFocused()

      await campoTitulo(v).fill(TITULOS.completa)
      await campoArtista(v).fill('Otro artista inventado')
      await campoArtista(v).press('Enter')
      await expect(v.getByRole('option')).toHaveCount(3)
      const get = srv.peticiones.filter((p) => p.ruta === '/api/get').at(-1)
      expect(get?.parametros).toMatchObject({
        track_name: TITULOS.completa,
        artist_name: 'Otro artista inventado',
        album_name: 'Álbum inventado',
        duration: '215'
      })
      await expect
        .poll(() => json(d, d.id).metadatos)
        .toMatchObject({ titulo: TITULOS.completa, artista: 'Otro artista inventado' })

      // Sin artista no hay `get`: se busca solo con `q`.
      srv.reiniciar()
      await campoArtista(v).fill('')
      await campoTitulo(v).press('Enter')
      await expect(v.getByRole('option')).toHaveCount(3)
      expect(srv.peticiones.some((p) => p.ruta === '/api/get')).toBe(false)
      expect(srv.peticiones.some((p) => p.parametros.q === TITULOS.completa)).toBe(true)

      // Enlace «Letra: LRCLIB» → `shell.openExternal` (sustituido).
      await app.evaluate(({ shell }) => {
        const g = globalThis as unknown as { __abiertos: string[] }
        g.__abiertos = []
        ;(shell as { openExternal: unknown }).openExternal = async (u: string) => {
          g.__abiertos.push(u)
        }
      })
      await v.getByRole('link', { name: TEXTO.atribucion }).click()
      await expect
        .poll(() =>
          app.evaluate(() => (globalThis as unknown as { __abiertos: string[] }).__abiertos)
        )
        .toEqual(['https://lrclib.net'])

      await irABiblioteca(v)
      await expect(tarjeta(v, TITULOS.completa)).toBeVisible()
      expect(json(d, d.id).metadatos.titulo).toBe(TITULOS.completa)
    })
  })

  test('banners de error de la búsqueda: siempre quedan Pegar e Importar', async () => {
    const d = await sembrarCon('letras-banners', SIN_LETRA, TITULOS.inexistente)
    await conApp(d, async (v, srv) => {
      await abrirLetra(v, TITULOS.inexistente)
      const disponibles = async (): Promise<void> => {
        await expect(botonPegar(v)).toBeEnabled()
        await expect(botonImportar(v)).toBeEnabled()
      }

      // No encontrada.
      await expect(v.getByText(TEXTO.error.LETRA_NO_ENCONTRADA.titulo)).toBeVisible()
      await expect(campoTitulo(v)).toBeFocused()
      await disponibles()

      // Instrumental.
      await buscarOtro(v, TITULOS.instrumental)
      await expect(v.getByText(TEXTO.error.INSTRUMENTAL.titulo)).toBeVisible()
      await disponibles()

      // Servicio caído (500).
      await buscarOtro(v, TITULOS.servicioRoto)
      await expect(v.getByText(TEXTO.error.SERVICIO_NO_DISPONIBLE.titulo)).toBeVisible()
      await expect(v.getByRole('button', { name: TEXTO.reintentar })).toBeVisible()
      await disponibles()

      // 429 corto: espera `Retry-After: 1` y llegan los resultados.
      srv.reiniciar()
      await buscarOtro(v, TITULOS.limiteCorto)
      await expect(v.getByRole('option')).toHaveCount(3, { timeout: 15_000 })
      const [primera, segunda] = srv.peticiones
      expect(primera?.estado).toBe(429)
      expect(segunda?.ruta).toBe(primera?.ruta)
      expect(segunda!.inicio - primera!.fin!).toBeGreaterThanOrEqual(900)
      await disponibles()

      // Tiempo agotado: el banner sale antes de 11 s.
      const antes = Date.now()
      await buscarOtro(v, TITULOS.lenta)
      await expect(v.getByText(TEXTO.error.SERVICIO_NO_DISPONIBLE.titulo)).toBeVisible({
        timeout: 11_000
      })
      expect(Date.now() - antes).toBeLessThan(11_000)
      await disponibles()

      // 429 largo (el último: el cliente se queda "en espera"): sin una segunda petición.
      srv.reiniciar()
      await buscarOtro(v, TITULOS.limiteLargo)
      await expect(v.getByText(TEXTO.error.SERVICIO_NO_DISPONIBLE.titulo)).toBeVisible()
      await disponibles()
      expect(srv.peticiones.filter((p) => p.escenario === 'limiteLargo')).toHaveLength(1)
    })
  })

  test('sin conexión: banner con Reintentar, Pegar e Importar', async () => {
    const d = await sembrarCon('letras-sinred', SIN_LETRA, TITULOS.completa)
    await conApp(
      d,
      async (v, srv) => {
        await abrirLetra(v, TITULOS.completa)
        await expect(v.getByText(TEXTO.error.SIN_CONEXION.titulo)).toBeVisible({ timeout: 15_000 })
        await expect(v.getByRole('button', { name: TEXTO.reintentar })).toBeVisible()
        await expect(botonPegar(v)).toBeEnabled()
        await expect(botonImportar(v)).toBeEnabled()
        expect(srv.peticiones).toHaveLength(0)
      },
      'http://lrclib.invalid'
    )
  })

  test('pegar texto con estrofas y texto LRC', async () => {
    const d = await sembrarCon('letras-pegar', SIN_LETRA, TITULOS.inexistente)
    await conApp(d, async (v) => {
      await abrirLetra(v, TITULOS.inexistente)
      await botonPegar(v).click()
      const area = v.getByRole('textbox', { name: 'Letra', exact: true })
      await area.fill(leerFixtureLetra('texto-plano.txt'))
      await expect(v.getByText('5 líneas · se sincronizarán en el editor')).toBeVisible()
      await usar(v).click()
      await expect(v.getByText('Letra actual · pegada · sin sincronizar · 5 líneas')).toBeVisible()
      let c = json(d, d.id)
      expect(c.letra.origen).toBe('manual')
      expect(c.letra.lineas.filter((l: { tipo: string }) => l.tipo === 'pausa')).toHaveLength(2)
      expect(c.letra.lineas.filter((l: { tipo: string }) => l.tipo === 'linea')).toHaveLength(5)
      expect(c.pasos.letra.estado).toBe('completado')

      // Texto LRC: aviso, tiempos conservados y la marca final como `fin_ms`.
      await v.getByRole('button', { name: TEXTO_ELEGIDA.otra }).click()
      await botonPegar(v).click()
      await v
        .getByRole('textbox', { name: 'Letra', exact: true })
        .fill('[00:12.00]Primera línea inventada\n[00:16.50]Segunda línea inventada\n[00:20.00]')
      await expect(
        v.getByText('Hemos detectado tiempos de sincronía y los conservaremos.')
      ).toBeVisible()
      await usar(v).click()
      await v.getByRole('dialog').getByRole('button', { name: TEXTO_SUSTITUIR.sustituir }).click()
      await expect(
        v.getByText('Letra actual · pegada · sincronizada por línea · 2 líneas')
      ).toBeVisible()
      c = json(d, d.id)
      const l = c.letra.lineas.filter((x: { tipo: string }) => x.tipo === 'linea')
      expect(l.map((x: { inicio_ms: number }) => x.inicio_ms)).toEqual([12000, 16500])
      expect(l[1].fin_ms).toBe(20000)
    })
  })

  test('importar .lrc mejorado, .txt en Windows-1252 y un archivo vacío', async () => {
    const d = await sembrarCon('letras-importar', SIN_LETRA, TITULOS.inexistente)
    await conApp(d, async (v) => {
      await abrirLetra(v, TITULOS.inexistente)

      // .lrc mejorado (sin letra previa: no pide confirmar).
      conArchivo(d, leerFixtureLetra('mejorado.lrc'))
      await botonImportar(v).click()
      await expect(
        v.getByText('Letra actual · de un archivo · sincronizada por línea · 2 líneas')
      ).toBeVisible()
      let c = json(d, d.id)
      expect(c.letra.origen).toBe('archivo')
      expect(c.letra.lineas[0].palabras).toBeNull()

      // .txt en Windows-1252: se decodifica bien y pide confirmar la sustitución.
      conArchivo(d, Buffer.from('Canción de añoranza\nÚltimo bis', 'latin1'))
      await v.getByRole('button', { name: 'Importar archivo', exact: true }).click()
      await expect(v.getByRole('dialog', { name: TEXTO_SUSTITUIR.titulo })).toBeVisible()
      await v.getByRole('button', { name: TEXTO_SUSTITUIR.sustituir }).click()
      await expect(
        v.getByText('Letra actual · de un archivo · sin sincronizar · 2 líneas')
      ).toBeVisible()
      c = json(d, d.id)
      expect(lineasDe(d, d.id).map((l) => l.texto)).toEqual(['Canción de añoranza', 'Último bis'])

      // Archivo vacío: error de archivo y la letra no cambia.
      conArchivo(d, '')
      await v.getByRole('button', { name: 'Importar archivo', exact: true }).click()
      await expect(
        v.getByRole('alert').filter({ hasText: TEXTO_IMPORTAR.errorArchivo })
      ).toBeVisible()
      await expect(v.getByRole('dialog')).toHaveCount(0)
      expect(json(d, d.id).letra).toEqual(c.letra)
    })
  })

  test('sustituir una letra sincronizada: Cancelar no cambia nada y Sustituir sí', async () => {
    const d = await sembrarCon('letras-sustituir', SIN_LETRA, TITULOS.completa)
    await conApp(d, async (v) => {
      await abrirLetra(v, TITULOS.completa)
      // Primera elección (sin letra previa, sin diálogo): la de sincronía por palabra (primera), 9002.
      await expect(v.getByRole('option')).toHaveCount(3)
      await usar(v).click()
      await expect(v.getByText(/^Letra actual · de LRCLIB · sincronizada por línea/)).toBeVisible()
      await v.getByRole('button', { name: TEXTO_ELEGIDA.otra }).click()
      await expect(v.getByRole('option')).toHaveCount(3)
      const antes = json(d, d.id).letra
      expect(antes.lrclib_id).toBe(9002)

      await usar(v).click()
      const dialogo = v.getByRole('dialog', { name: TEXTO_SUSTITUIR.titulo })
      await expect(dialogo).toContainText(TEXTO_SUSTITUIR.conSincronia)
      await dialogo.getByRole('button', { name: TEXTO_SUSTITUIR.cancelar }).click()
      await expect(dialogo).toHaveCount(0)
      expect(json(d, d.id).letra).toEqual(antes)

      await v.getByRole('listbox').press('ArrowDown')
      await usar(v).click()
      await v
        .getByRole('dialog', { name: TEXTO_SUSTITUIR.titulo })
        .getByRole('button', { name: TEXTO_SUSTITUIR.sustituir })
        .click()
      await expect(v.getByText(/^Letra actual · de LRCLIB · sincronizada por línea/)).toBeVisible()
      await expect.poll(() => json(d, d.id).letra.lrclib_id).toBe(9001)
    })
  })

  test('edición en C, tarjeta con líneas por sincronizar y relanzar la app', async () => {
    const d = await sembrarCon('letras-edicion', SIN_LETRA, 'Tema editado')
    const textos = [
      'Uno inventado',
      'Dos inventado',
      'Tres inventado',
      'Cuatro inventado',
      'Cinco inventado'
    ]
    const srv = await iniciarServidorLrclib()
    let app = await lanzar(d, srv.url)
    try {
      let v = await app.firstWindow()
      await abrirLetra(v, 'Tema editado')
      // Letra con tiempos pegada en formato LRC; C la muestra como texto.
      await botonPegar(v).click()
      await v
        .getByRole('textbox', { name: 'Letra', exact: true })
        .fill(textos.map((t, i) => `[00:${10 + i * 4}.00]${t}`).join('\n'))
      await usar(v).click()
      await expect(
        v.getByText(/^Letra actual · pegada · sincronizada por línea · 5 líneas/)
      ).toBeVisible()
      const ids = (json(d, d.id).letra.lineas as { id: string }[]).map((l) => l.id)
      const area = v.getByLabel(TEXTO_ELEGIDA.etiquetaArea)
      await expect(area).toHaveValue(textos.join('\n'))
      await area.fill(
        ['Uno cambiado', 'Dos   inventado ', 'Cuatro inventado', 'Cinco inventado'].join('\n')
      )
      await area.blur()
      await expect.poll(() => lineasDe(d, d.id).length).toBe(4)
      const l = json(d, d.id).letra.lineas
      expect(l[0]).toMatchObject({ texto: 'Uno cambiado', inicio_ms: null })
      expect(l[1]).toMatchObject({ id: ids[1], inicio_ms: 14_000 })
      expect(l[2]).toMatchObject({ id: ids[3], inicio_ms: 22_000 })
      expect(l[3]).toMatchObject({ id: ids[4], inicio_ms: 26_000 })

      await irABiblioteca(v)
      await expect(tarjeta(v, 'Tema editado')).toContainText('Falta 1 línea por sincronizar')

      // Cerrar y relanzar: la letra sigue igual y «Continuar» abre el Editor.
      const guardada = json(d, d.id).letra
      await app.close()
      app = await lanzar(d, srv.url)
      v = await app.firstWindow()
      expect(json(d, d.id).letra).toEqual(guardada)
      await expect(tarjeta(v, 'Tema editado')).toContainText('Falta 1 línea por sincronizar')
      await tarjeta(v, 'Tema editado')
        .getByRole('button', { name: /^Continuar/ })
        .click()
      await expect(v.getByRole('heading', { level: 1, name: 'Editor' })).toBeVisible()
    } finally {
      await app.close().catch(() => undefined)
      await srv.cerrar()
    }
  })
})

/** Escribe el archivo que "elige" el diálogo de pruebas (siempre la misma ruta). */
function conArchivo(d: Datos, contenido: string | Buffer): void {
  writeFileSync(d.archivo, contenido)
}

test.describe('comprobar la letra con la voz (feature 4)', () => {
  test.describe.configure({ timeout: 90_000 })
  const inicios = (d: Datos & { id: string }) =>
    (json(d, d.id).letra.lineas as { tipo: string; inicio_ms: number | null }[])
      .filter((l) => l.tipo === 'linea')
      .map((l) => l.inicio_ms)

  test('candidatos comprobados: el desfasado se guarda corregido y el que no encaja explica por qué', async () => {
    const d = await sembrarConVoz('letras-voz', TITULOS.conVoz)
    await conApp(d, async (v) => {
      await abrirLetra(v, TITULOS.conVoz)
      const opciones = v.getByRole('option')
      await expect(opciones).toHaveCount(3)
      const coincide = opciones.filter({ hasText: 'Tema con voz — Artista' }).filter({
        hasNotText: /\(/
      })
      const desfasada = opciones.filter({ hasText: '(adelantada)' })
      const otra = opciones.filter({ hasText: '(otra versión)' })
      await expect(coincide).toContainText(CC.coincide, { timeout: 40_000 })
      await expect(desfasada).toContainText(CC.adelantada('0,8'))
      await expect(otra).toContainText(CC.noCoincide)

      // La que no encaja lista sus motivos con tramos en m:ss.
      await otra.click()
      const bloque = v.getByRole('region', { name: CC.titulo })
      await expect(bloque).toContainText(/líneas? caen? donde no hay voz/)
      await expect(bloque).toContainText(CC.noCoincideAyuda)

      // La desfasada se guarda con la corrección: tiempos intactos, offset y desfase anotados.
      await desfasada.click()
      await expect(bloque).toContainText('Toda la letra sale 0,8 s antes que la voz')
      await usar(v).click()
      await expect(v.getByText(/Movimos toda la letra 0,8 s más tarde/)).toBeVisible()
      await expect.poll(() => json(d, d.id).letra.offset_ms).toBeGreaterThanOrEqual(750)
      const letra = json(d, d.id).letra
      expect(Math.abs(letra.offset_ms - DESFASE_CON_VOZ_MS)).toBeLessThanOrEqual(50)
      expect(letra.desfase_corregido_ms).toBe(letra.offset_ms)
      expect(inicios(d)).toEqual([1200, 6200, 11_200, 16_200, 21_200, 26_200])

      await v.getByRole('button', { name: CC.boton.quitar }).click()
      await expect.poll(() => json(d, d.id).letra.offset_ms).toBe(0)
      expect(json(d, d.id).letra.desfase_corregido_ms).toBeUndefined()
      await expect(v.getByRole('button', { name: CC.boton.corregir })).toBeVisible()
      expect(inicios(d)).toEqual([1200, 6200, 11_200, 16_200, 21_200, 26_200])
    })
  })

  // F4-L2 (revisión 2026-11-22): con una limitación, el candidato dice «No podemos comprobarla…», la vista
  // previa da el motivo, no se ofrece corregir y usarla no mueve nada. Candidato sin fines (escenario `limitada`).
  for (const [limitacion, duracionPulsoMs] of [
    ['sinContraste', 4000],
    ['vozContinua', 4500]
  ] as const) {
    test(`limitación «${limitacion}»: «No podemos comprobarla», sin corrección y sin cambiar los tiempos`, async () => {
      const d = await sembrarConVoz(`letras-limitada-${limitacion}`, TITULOS.limitada, {
        ...VOZ_SINTETICA,
        duracionPulsoMs
      })
      await conApp(d, async (v) => {
        await abrirLetra(v, TITULOS.limitada)
        const opciones = v.getByRole('option')
        await expect(opciones).toHaveCount(1)
        await expect(opciones.first()).toContainText(CC.dudosaLimitada, { timeout: 40_000 })
        await expect(opciones.first()).not.toContainText(CC.coincide)
        await opciones.first().click()
        const bloque = v.getByRole('region', { name: CC.titulo })
        await expect(bloque).toContainText(CC.limitacion[limitacion])
        await expect(v.getByRole('button', { name: CC.boton.corregir })).toHaveCount(0)

        await usar(v).click()
        await expect(v.getByText(CC.actual.limitada(limitacion))).toBeVisible({ timeout: 30_000 })
        expect(lineasDe(d, d.id)).toHaveLength(6)
        const letra = json(d, d.id).letra
        expect(letra.offset_ms).toBe(0)
        expect(letra.desfase_corregido_ms).toBeUndefined()
        expect(inicios(d)).toEqual([2000, 7000, 12_000, 17_000, 22_000, 27_000])
        await expect(v.getByRole('button', { name: CC.boton.corregir })).toHaveCount(0)
      })
    })
  }

  test('comprobación diferida: la letra intacta se corrige sola al quedar listos los picos y el toast la deshace', async () => {
    const d = await sembrarConVoz('letras-diferida', 'Tema diferido')
    const ruta = join(d.datos, 'biblioteca', d.id, 'cancion.json')
    const c = JSON.parse(readFileSync(ruta, 'utf8'))
    c.letra = {
      origen: 'lrclib',
      lrclib_id: 1,
      offset_ms: 0,
      intacta: true,
      lineas: Array.from({ length: 6 }, (_, i) => ({
        id: `d${i}`,
        tipo: 'linea',
        texto: `Verso inventado ${i + 1}`,
        inicio_ms: 1200 + i * 5000,
        fin_ms: 3200 + i * 5000,
        palabras: null
      }))
    }
    c.pasos.letra = { estado: 'completado', actualizado: '2026-11-22T10:00:00Z', error: null }
    writeFileSync(ruta, JSON.stringify(c, null, 2))
    await conApp(d, async (v) => {
      // Con la vista montada: un aviso emitido antes de que el renderer escuche se pierde.
      await expect(v.getByRole('heading', { level: 1, name: /Biblioteca/ })).toBeVisible()
      // Los picos aún no existen: pedirlos los genera y, al quedar listos, main comprueba la letra.
      await v.evaluate(async (id) => {
        const api = (globalThis as unknown as { shinobi: ApiShinobiLetras }).shinobi
        for (let i = 0; i < 80; i++) {
          if ((await api.picos.solicitar(id)).estado === 'lista') return
          await new Promise((r) => setTimeout(r, 500))
        }
      }, d.id)
      await expect(
        v.getByText(/Movimos la letra de «Tema diferido» 0,8 s más tarde para que coincida/)
      ).toBeVisible({ timeout: 30_000 })
      await expect.poll(() => json(d, d.id).letra.offset_ms).toBeGreaterThanOrEqual(750)
      expect(json(d, d.id).letra.desfase_corregido_ms).toBe(json(d, d.id).letra.offset_ms)
      expect(json(d, d.id).letra.intacta).toBe(true)
      expect(inicios(d)).toEqual([1200, 6200, 11_200, 16_200, 21_200, 26_200])

      await v.getByRole('button', { name: 'Deshacer' }).click()
      await expect.poll(() => json(d, d.id).letra.offset_ms).toBe(0)
      expect(json(d, d.id).letra.desfase_corregido_ms).toBeUndefined()
    })
  })
})

interface ApiShinobiLetras {
  picos: { solicitar(id: string): Promise<{ estado: string }> }
}
