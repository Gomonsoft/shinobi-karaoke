import { describe, expect, it, vi } from 'vitest'
import {
  CANALES,
  CONTRATO,
  configPredeterminada,
  enlacePermitido,
  estiloPredeterminado,
  type Cancion,
  type GuardarTiempos,
  ErrorDatosInvalidos
} from '../../shared'
import { ErrorBiblioteca, type EventoCancion, type ResumenCancion } from '../biblioteca'
import { lista } from '../../shared/__fixtures__'
import { crearManejadores, registrarIpc, type DependenciasIpc, type IpcMainLike } from './handlers'

const resumen = (id: string, miniatura: string | null = null): ResumenCancion => ({
  id,
  titulo: 'T',
  artista: 'A',
  duracionMs: 1000,
  estado: 'borrador',
  modalidad: 'karaoke',
  modificada: '2026-01-01T00:00:00.000Z',
  creada: '2026-01-01T00:00:00.000Z',
  estilo: null,
  album: null,
  claves: { artista: 'a', album: null },
  apariencia: {
    modo: 'propio',
    procedencia: 'propio',
    temaId: null,
    temaNombre: null,
    neutra: false,
    alHeredar: { procedencia: 'incluido', temaId: null, temaNombre: null },
    procedenciaEspera: 'propio',
    procedenciaPantalla: 'propio'
  },
  miniatura,
  pasos: null,
  incompleta: false,
  lineasSinSincronizar: 0,
  danada: false,
  motivo: null
})

const TEMA_ID = '0b9f7a4e-3c1d-4f6a-9d2e-5a8b1c7e4f30'

/** Servicio de temas simulado: cada método devuelve lo mínimo que acepta el contrato. */
function temasSimulados() {
  const tema = { id: TEMA_ID, nombre: 'Neón', revision: 1, estilo: estiloPredeterminado() }
  const resultado = { catalogoEscrito: true, canciones: [] }
  return {
    catalogo: vi.fn(() => ({ temas: [] })),
    previsualizar: vi.fn(() => Promise.resolve({ ficha: TEMA_ID })),
    ejecutar: vi.fn(() => Promise.resolve(resultado)),
    crear: vi.fn(() => Promise.resolve(tema)),
    renombrar: vi.fn(() => Promise.resolve(tema)),
    duplicar: vi.fn(() => Promise.resolve(tema)),
    reanudarBorrado: vi.fn(() => Promise.resolve(resultado)),
    cancelarBorrado: vi.fn(() => Promise.resolve()),
    descartarAvisoApartado: vi.fn(() => Promise.resolve())
  }
}

function crearDeps() {
  const oyentesCancion: ((e: EventoCancion) => void)[] = []
  const oyentesTrabajo: ((t: unknown) => void)[] = []
  const oyentesProgreso: ((p: unknown) => void)[] = []
  const oyentesRtProgreso: ((p: unknown) => void)[] = []
  const oyentesRtCambio: ((e: unknown) => void)[] = []
  const oyentesConfig: ((c: ReturnType<typeof configPredeterminada>) => void)[] = []
  const deps = {
    temas: temasSimulados(),
    biblioteca: {
      listar: vi.fn(() => [resumen('abc', '/ruta/absoluta/miniatura.jpg'), resumen('d')]),
      obtener: vi.fn<(id: string) => Cancion | null>(() => null),
      valoresDatos: vi.fn(() => ({
        artistas: [{ valor: 'Yo', clave: 'yo', canciones: 2 }],
        albumes: []
      })),
      actualizar: vi.fn((id: string) => Promise.resolve(resumen(id))),
      guardarApariencia: vi.fn((id: string) => Promise.resolve(resumen(id))),
      resolver: vi.fn(() => ({
        estilo: estiloPredeterminado(),
        procedencia: 'artista' as const,
        temaId: TEMA_ID,
        temaNombre: 'Neón',
        neutra: false,
        alHeredar: { procedencia: 'predeterminado' as const, temaId: TEMA_ID, temaNombre: 'Neón' }
      })),
      marcarLista: vi.fn((id: string) => Promise.resolve(resumen(id))),
      comprobarPistas: vi.fn((id: string) => Promise.resolve(resumen(id))),
      volverABorrador: vi.fn((id: string) => Promise.resolve(resumen(id))),
      marcarPreparacionRevisada: vi.fn((id: string) => Promise.resolve(resumen(id))),
      eliminar: vi.fn(() => Promise.resolve()),
      mostrarEnCarpeta: vi.fn(() => Promise.resolve()),
      suscribir: vi.fn((cb: (e: EventoCancion) => void) => {
        oyentesCancion.push(cb)
        return () => oyentesCancion.splice(0)
      })
    },
    fuente: {
      importar: vi.fn(() =>
        Promise.resolve({
          importacionId: 'imp1',
          nombre: 'a.wav',
          duracionMs: 30000,
          metadatos: { titulo: 'a', artista: '', album: '' },
          gananciaDb: 1.5,
          larga: false
        })
      ),
      cancelar: vi.fn(() => Promise.resolve()),
      confirmar: vi.fn((id: string) => Promise.resolve(resumen(id))),
      descartar: vi.fn(() => Promise.resolve())
    },
    elegirArchivoAudio: vi.fn(() => Promise.resolve('/x/a.wav' as string | null)),
    trabajos: {
      listar: vi.fn(() => []),
      cancelar: vi.fn(() => Promise.resolve(true)),
      hayPendientes: vi.fn(() => false),
      suscribir: vi.fn((cb: (t: unknown) => void) => {
        oyentesTrabajo.push(cb)
        return () => oyentesTrabajo.splice(0)
      }),
      suscribirProgreso: vi.fn((cb: (p: unknown) => void) => {
        oyentesProgreso.push(cb)
        return () => oyentesProgreso.splice(0)
      })
    },
    config: {
      obtener: vi.fn(() => configPredeterminada()),
      actualizar: vi.fn(() => Promise.resolve(configPredeterminada())),
      suscribir: vi.fn((cb: (c: ReturnType<typeof configPredeterminada>) => void) => {
        oyentesConfig.push(cb)
        return () => oyentesConfig.splice(0)
      })
    },
    runtime: {
      estado: vi.fn(() => Promise.resolve(estadoRt)),
      requisitos: vi.fn(() => Promise.resolve({})),
      instalar: vi.fn(),
      pausar: vi.fn(() => Promise.resolve()),
      detalles: vi.fn(() => Promise.resolve('detalles')),
      estimarSeparacion: vi.fn(() => ({ min: 1, max: 2, origen: 'estimado' as const })),
      aceptarYUsarRapido: vi.fn(() => Promise.resolve()),
      volverACalidad: vi.fn(() => Promise.resolve()),
      cancelarVolverACalidad: vi.fn(),
      alProgreso: vi.fn((cb: (p: unknown) => void) => {
        oyentesRtProgreso.push(cb)
        return () => oyentesRtProgreso.splice(0)
      }),
      alCambiar: vi.fn((cb: (e: unknown) => void) => {
        oyentesRtCambio.push(cb)
        return () => oyentesRtCambio.splice(0)
      })
    },
    confirmarCierre: vi.fn(() => Promise.resolve()),
    salir: vi.fn(),
    infoSistema: vi.fn(() => ({
      version: '1.0.0',
      compilacion: { canal: 'local', numero: null, commit: null },
      so: 'Test 1',
      plataforma: 'linux',
      youtube: true,
      versionSo: '6.1',
      arquitectura: 'x64',
      emulada: false,
      ytdlp: { version: '2026.10.01', ultimaComprobacion: null }
    })),
    abrirExterno: vi.fn(() => Promise.resolve()),
    textoLegal: vi.fn((tipo: string) => Promise.resolve(`texto ${tipo}`)),
    abrirCarpetaDatos: vi.fn(() => Promise.resolve()),
    registrar: vi.fn()
  }
  return {
    deps: deps as unknown as DependenciasIpc & typeof deps,
    oyentesCancion,
    oyentesConfig,
    oyentesTrabajo,
    oyentesProgreso,
    oyentesRtProgreso,
    oyentesRtCambio
  }
}

const estadoRt = {
  estado: 'pendiente',
  fases: { motor: 'pendiente', componentes: 'pendiente', modelo: 'pendiente' },
  error: null,
  perfilPrevisto: 'mps',
  perfil: null,
  motivoRebaja: null,
  modo: 'calidad',
  bytesRestantes: 1000,
  rapidoPendiente: false,
  ofrecerRapido: false,
  volverACalidad: null
}

describe('manejadores IPC', () => {
  it('valida argumentos y remitente del modo reproductor y difunde la pantalla completa', async () => {
    const { deps } = crearDeps()
    const manejadores = new Map<string, (e: unknown, ...a: unknown[]) => unknown>()
    const enviarA = vi.fn()
    const modoReproductor = vi.fn()
    const baja = vi.fn()
    let emitir: ((activa: boolean) => void) | undefined
    const desregistrar = registrarIpc(
      { handle: (c, f) => void manejadores.set(c, f), removeHandler: () => undefined },
      {
        ...deps,
        ventana: {
          modoReproductor,
          fijarPantallaCompleta: vi.fn(),
          estaEnPantallaCompleta: () => false,
          evitarReposo: vi.fn(),
          suscribir(cb) {
            emitir = cb
            return baja
          }
        }
      },
      { remitenteValido: (e) => e === 'mio', enviarA }
    )
    const modo = manejadores.get(CANALES.ventana.modoReproductor)!
    for (const [origen, valor] of [
      ['mio', 'si'],
      ['ajeno', true]
    ]) {
      expect(await modo(origen, valor)).toMatchObject({
        ok: false,
        error: { codigo: 'ARGUMENTOS_NO_VALIDOS' }
      })
    }
    expect(modoReproductor).not.toHaveBeenCalled()
    expect(await modo('mio', true)).toMatchObject({ ok: true })
    expect(modoReproductor).toHaveBeenCalledWith(true)
    emitir?.(true)
    expect(enviarA).toHaveBeenCalledWith('principal', CANALES.eventos.pantallaCompleta, true)
    desregistrar()
    expect(baja).toHaveBeenCalledOnce()
  })

  it('comprueba las pistas de la canción y devuelve su resumen', async () => {
    const { deps } = crearDeps()
    const comprobar = crearManejadores(deps)[CANALES.biblioteca.comprobarPistas]
    expect(await comprobar(['abc'])).toMatchObject({ ok: true, valor: { id: 'abc' } })
    expect(deps.biblioteca.comprobarPistas).toHaveBeenCalledWith('abc')
  })

  it('listar devuelve URLs shinobi-media y nunca rutas absolutas', async () => {
    const { deps } = crearDeps()
    const r = await crearManejadores(deps)[CANALES.biblioteca.listar]([])
    expect(r).toMatchObject({ ok: true })
    const lista = (r as { valor: { id: string; miniatura: string | null }[] }).valor
    expect(lista[0]?.miniatura).toBe('shinobi-media://abc/fuente/miniatura.jpg')
    expect(lista[1]?.miniatura).toBeNull()
    expect(JSON.stringify(lista)).not.toContain('/ruta/absoluta')
  })

  it('los canales de 0.2.2 responden «no implementado», validan argumentos y exigen la principal', async () => {
    const { deps } = crearDeps()
    const m = crearManejadores(deps)
    // Alineación: aún sin servicio (feature 10).
    const canal = CANALES.alineacion.estado
    expect(await m[canal]([])).toEqual({
      ok: false,
      error: { codigo: 'ERROR_INTERNO', mensaje: 'No implementado.' }
    })
    expect(await m[canal](['sobra'])).toMatchObject({
      ok: false,
      error: { codigo: 'ARGUMENTOS_NO_VALIDOS' }
    })
    const r = await m[canal]([], { rol: 'secundaria', sender: null })
    expect(r).toMatchObject({ ok: false })
    expect(r.ok === false && r.error.codigo).not.toBe('ERROR_INTERNO')
    expect(await m[CANALES.alineacion.estado]([])).toMatchObject({
      error: { codigo: 'ERROR_INTERNO' }
    })
  })

  it('la preparación (0308): previsualizar, preparar y cancelar llaman al servicio con ids válidos', async () => {
    const { deps } = crearDeps()
    const preparacion = {
      previsualizar: vi.fn(() => [{ id: 'a', aplica: true, pasos: ['buscando_letra'] }]),
      preparar: vi.fn(() => ({ aceptadas: ['a'], omitidas: [] })),
      cancelar: vi.fn(() => Promise.resolve())
    }
    const m = crearManejadores({ ...deps, preparacion })
    expect(await m[CANALES.preparacion.previsualizar]([{ ids: ['a'] }])).toMatchObject({
      ok: true,
      valor: [{ id: 'a', aplica: true }]
    })
    expect(await m[CANALES.preparacion.preparar]([{ ids: ['a'] }])).toMatchObject({
      ok: true,
      valor: { aceptadas: ['a'], omitidas: [] }
    })
    expect(await m[CANALES.preparacion.cancelar]([{ id: 'a' }])).toMatchObject({ ok: true })
    expect(preparacion.preparar).toHaveBeenCalledWith(['a'], undefined)
    // Segundo argumento opcional: la confirmación de fines sin marca (0380); otras claves no valen.
    await m[CANALES.preparacion.preparar]([{ ids: ['a'] }, { finesSinMarca: true }])
    expect(preparacion.preparar).toHaveBeenLastCalledWith(['a'], { finesSinMarca: true })
    expect(await m[CANALES.preparacion.preparar]([{ ids: ['a'] }, { otra: true }])).toMatchObject({
      ok: false,
      error: { codigo: 'ARGUMENTOS_NO_VALIDOS' }
    })
    expect(preparacion.cancelar).toHaveBeenCalledWith('a')
    expect(await m[CANALES.preparacion.preparar]([{ ids: [] }])).toMatchObject({
      ok: false,
      error: { codigo: 'ARGUMENTOS_NO_VALIDOS' }
    })
    expect(preparacion.preparar).toHaveBeenCalledTimes(2)
  })

  it('la cola de preparación (0309): pausar, reanudar, reintentarFallidas y tanda', async () => {
    const { deps } = crearDeps()
    const cola = {
      pausar: vi.fn(() => Promise.resolve()),
      reanudar: vi.fn(() => Promise.resolve()),
      reintentarFallidas: vi.fn(() => Promise.resolve()),
      estado: vi.fn(() => null)
    }
    const m = crearManejadores({ ...deps, colaPreparacion: cola })
    for (const [canal, f] of [
      [CANALES.preparacion.pausar, cola.pausar],
      [CANALES.preparacion.reanudar, cola.reanudar],
      [CANALES.preparacion.reintentarFallidas, cola.reintentarFallidas]
    ] as const) {
      expect(await m[canal]([])).toMatchObject({ ok: true })
      expect(f).toHaveBeenCalledOnce()
    }
    expect(await m[CANALES.preparacion.tanda]([])).toEqual({ ok: true, valor: null })
    expect(await m[CANALES.preparacion.pausar](['sobra'])).toMatchObject({
      ok: false,
      error: { codigo: 'ARGUMENTOS_NO_VALIDOS' }
    })
  })

  it('rechaza argumentos inválidos sin llamar al servicio', async () => {
    const { deps } = crearDeps()
    const m = crearManejadores(deps)
    const casos: [string, unknown[]][] = [
      [CANALES.biblioteca.listar, ['sobra']],
      [CANALES.biblioteca.obtener, []],
      [CANALES.biblioteca.obtener, [42]],
      [CANALES.biblioteca.eliminar, ['']],
      [CANALES.biblioteca.actualizarMetadatos, ['x', { titulo: '', artista: '', album: null }]],
      [
        CANALES.biblioteca.actualizarMetadatos,
        ['x', { titulo: 't', artista: 'a', album: null, id: 'z' }]
      ],
      [CANALES.config.actualizar, [{ instalacion: { estado: 'completa' } }]],
      [CANALES.config.actualizar, [{ reproductor: { volumen: 5 } }]],
      [CANALES.config.actualizar, [{ ultima_comprobacion_ytdlp: null }]],
      [CANALES.config.actualizar, [{ editor: { paneles: { lista: { ancho: 255 } } } }]],
      [CANALES.config.actualizar, [{ editor: { paneles: { lista: { ancho: 300.5 } } } }]],
      [CANALES.config.actualizar, [{ editor: { paneles: { linea_tiempo: { alto: 175 } } } }]],
      [CANALES.config.actualizar, [{ editor: { paneles: { lista: { otra: 1 } } } }]],
      [CANALES.sistema.abrirEnlace, ['http://lrclib.net/']],
      [CANALES.sistema.abrirEnlace, ['file:///etc/passwd']]
    ]
    for (const [canal, args] of casos) {
      const r = await m[canal as keyof typeof m](args)
      expect(r, canal).toEqual({
        ok: false,
        error: { codigo: 'ARGUMENTOS_NO_VALIDOS', mensaje: expect.any(String) }
      })
    }
    expect(deps.biblioteca.eliminar).not.toHaveBeenCalled()
    expect(deps.biblioteca.actualizar).not.toHaveBeenCalled()
    expect(deps.config.actualizar).not.toHaveBeenCalled()
    expect(deps.abrirExterno).not.toHaveBeenCalled()
  })

  it('fuente: importar, cancelar (con y sin id), confirmar y descartar; argumentos inválidos rechazados', async () => {
    const { deps } = crearDeps()
    const m = crearManejadores(deps)
    const lectura = await m[CANALES.fuente.importarArchivo](['/x/a.wav'])
    expect(lectura).toMatchObject({ ok: true, valor: { importacionId: 'imp1', gananciaDb: 1.5 } })
    expect(await m[CANALES.fuente.cancelarImportacion]([])).toEqual({ ok: true, valor: undefined })
    expect(deps.fuente.cancelar).toHaveBeenLastCalledWith(undefined)
    await m[CANALES.fuente.cancelarImportacion](['imp1'])
    expect(deps.fuente.cancelar).toHaveBeenLastCalledWith('imp1')
    const meta = { titulo: 'T', artista: '', album: null }
    const conf = await m[CANALES.fuente.confirmarArchivo](['imp1', meta])
    expect(conf).toMatchObject({ ok: true, valor: { id: 'imp1' } })
    await m[CANALES.fuente.descartarImportacion](['imp1'])
    expect(deps.fuente.descartar).toHaveBeenCalledWith('imp1')
    expect(await m[CANALES.sistema.elegirArchivoAudio]([])).toEqual({ ok: true, valor: '/x/a.wav' })
    // Ni ganancia ni rutas pueden venir del renderer.
    const casos: [string, unknown[]][] = [
      [CANALES.fuente.importarArchivo, []],
      [CANALES.fuente.importarArchivo, ['']],
      [CANALES.fuente.confirmarArchivo, ['imp1', { ...meta, ganancia_db: 20 }]],
      [CANALES.fuente.confirmarArchivo, ['imp1', { ...meta, titulo: '  ' }]],
      [CANALES.fuente.descartarImportacion, []]
    ]
    for (const [canal, args] of casos) {
      const r = await m[canal as keyof typeof m](args)
      expect(r, canal).toMatchObject({ ok: false, error: { codigo: 'ARGUMENTOS_NO_VALIDOS' } })
    }
    expect(deps.fuente.confirmar).toHaveBeenCalledTimes(1)
  })

  it('youtube: delega en el servicio, no admite URL en confirmar y desactivado responde ARGUMENTOS_NO_VALIDOS', async () => {
    const { deps } = crearDeps()
    const youtube = {
      info: vi.fn(() => Promise.resolve({ consultaId: 'c1' })),
      cancelarInfo: vi.fn(() => Promise.resolve()),
      confirmar: vi.fn(() => Promise.resolve({ id: 'abc', miniatura: null })),
      reintentar: vi.fn(() => Promise.resolve())
    }
    const m = crearManejadores({ ...deps, youtube } as unknown as DependenciasIpc)
    const meta = { titulo: 'T', artista: '', album: null }
    expect(await m[CANALES.fuente.infoYoutube](['https://youtu.be/aaaaaaaaaaa'])).toMatchObject({
      ok: true
    })
    await m[CANALES.fuente.cancelarInfo]([])
    expect(youtube.cancelarInfo).toHaveBeenLastCalledWith(undefined)
    await m[CANALES.fuente.confirmarYoutube](['c1', meta, { cancionId: 'abc' }])
    expect(youtube.confirmar).toHaveBeenLastCalledWith('c1', meta, { cancionId: 'abc' })
    await m[CANALES.fuente.reintentar](['abc'])
    expect(youtube.reintentar).toHaveBeenCalledWith('abc')
    // El renderer no puede enviar la URL al confirmar.
    const r = await m[CANALES.fuente.confirmarYoutube](['c1', meta, { url: 'https://x' }])
    expect(r).toMatchObject({ ok: false, error: { codigo: 'ARGUMENTOS_NO_VALIDOS' } })
    expect(youtube.confirmar).toHaveBeenCalledTimes(1)

    const sin = crearManejadores(deps)
    for (const [canal, args] of [
      [CANALES.fuente.infoYoutube, ['https://youtu.be/aaaaaaaaaaa']],
      [CANALES.fuente.cancelarInfo, []],
      [CANALES.fuente.confirmarYoutube, ['c1', meta]],
      [CANALES.fuente.reintentar, ['abc']]
    ] as [string, unknown[]][]) {
      expect(await sin[canal as keyof typeof sin](args), canal).toMatchObject({
        ok: false,
        error: { codigo: 'ARGUMENTOS_NO_VALIDOS' }
      })
    }
  })

  it('fuente: el error de la importación llega con código y detalles', async () => {
    const { deps } = crearDeps()
    deps.fuente.importar.mockRejectedValueOnce(
      Object.assign(new Error('No podemos leerlo'), {
        codigo: 'FORMATO_NO_SOPORTADO',
        detalles: 'x'
      })
    )
    const r = await crearManejadores(deps)[CANALES.fuente.importarArchivo](['/x/a.wav'])
    expect(r).toEqual({
      ok: false,
      error: { codigo: 'FORMATO_NO_SOPORTADO', mensaje: 'No podemos leerlo', detalles: 'x' }
    })
  })

  it('trabajos: listar, cancelar y hayPendientes; id vacío rechazado', async () => {
    const { deps } = crearDeps()
    const m = crearManejadores(deps)
    expect(await m[CANALES.trabajos.listar]([])).toEqual({ ok: true, valor: [] })
    expect(await m[CANALES.trabajos.hayPendientes]([])).toEqual({ ok: true, valor: false })
    expect(await m[CANALES.trabajos.cancelar](['t1'])).toEqual({ ok: true, valor: true })
    expect(deps.trabajos.cancelar).toHaveBeenCalledWith('t1')
    expect((await m[CANALES.trabajos.cancelar]([''])).ok).toBe(false)
    expect((await m[CANALES.trabajos.cancelar]([])).ok).toBe(false)
  })

  it('actualizarMetadatos solo pasa metadatos al servicio y marca como del usuario lo que cambia', async () => {
    const { deps } = crearDeps()
    deps.biblioteca.obtener.mockReturnValue(lista())
    const previos = lista().metadatos
    const r = await crearManejadores(deps)[CANALES.biblioteca.actualizarMetadatos]([
      'abc',
      { titulo: 'Nuevo', artista: previos.artista, album: previos.album }
    ])
    expect(r.ok).toBe(true)
    expect(deps.biblioteca.actualizar).toHaveBeenCalledWith('abc', {
      metadatos: {
        titulo: 'Nuevo',
        artista: previos.artista,
        album: previos.album,
        origen: { titulo: 'usuario' }
      }
    })
  })

  it('letras.candidatoPorId pide el texto de un candidato guardado', async () => {
    const { deps } = crearDeps()
    const candidatoPorId = vi.fn(() => Promise.resolve(null))
    deps.letras = { candidatoPorId } as never
    const m = crearManejadores(deps)[CANALES.letras.candidatoPorId]
    expect(await m([{ cancionId: 'abc', lrclibId: 9001 }])).toEqual({ ok: true, valor: null })
    expect(candidatoPorId).toHaveBeenCalledWith('abc', 9001)
    expect((await m([{ cancionId: 'abc', lrclibId: 0 }])).ok).toBe(false)
  })

  it('biblioteca.valoresDatos devuelve artistas y álbumes del índice', async () => {
    const { deps } = crearDeps()
    const r = await crearManejadores(deps)[CANALES.biblioteca.valoresDatos]([])
    expect(r).toEqual({
      ok: true,
      valor: { artistas: [{ valor: 'Yo', clave: 'yo', canciones: 2 }], albumes: [] }
    })
  })

  it('config.actualizar acepta solo los campos permitidos', async () => {
    const { deps } = crearDeps()
    const parcial = {
      reproductor: { volumen: 0.5 },
      aviso_youtube_aceptado: '2026-01-01T00:00:00.000Z'
    }
    const r = await crearManejadores(deps)[CANALES.config.actualizar]([parcial])
    expect(r.ok).toBe(true)
    expect(deps.config.actualizar).toHaveBeenCalledWith(parcial)
  })

  it('config.actualizar rechaza separacion.modo y separacion.rapido_aceptado', async () => {
    const { deps } = crearDeps()
    const m = crearManejadores(deps)
    for (const separacion of [{ modo: 'rapido' }, { rapido_aceptado: '2026-11-05T10:00:00Z' }]) {
      const r = await m[CANALES.config.actualizar]([{ separacion }])
      expect(r.ok).toBe(false)
    }
    expect(deps.config.actualizar).not.toHaveBeenCalled()
  })

  it('traduce los errores a { codigo, mensaje } y oculta los desconocidos', async () => {
    const { deps } = crearDeps()
    deps.biblioteca.eliminar.mockRejectedValueOnce(
      new ErrorBiblioteca('ARGUMENTOS_NO_VALIDOS', 'No existe la canción x.')
    )
    deps.biblioteca.volverABorrador.mockRejectedValueOnce(new Error('/secreto/ruta EACCES'))
    deps.config.actualizar.mockRejectedValueOnce(new ErrorDatosInvalidos('detalle interno'))
    const m = crearManejadores(deps)
    expect(await m[CANALES.biblioteca.eliminar](['x'])).toEqual({
      ok: false,
      error: { codigo: 'ARGUMENTOS_NO_VALIDOS', mensaje: 'No existe la canción x.' }
    })
    const interno = await m[CANALES.biblioteca.volverABorrador](['x'])
    expect(interno).toEqual({
      ok: false,
      error: { codigo: 'ERROR_INTERNO', mensaje: 'Algo salió mal.' }
    })
    expect(deps.registrar).toHaveBeenCalledWith('error', expect.stringContaining('/secreto/ruta'))
    const cfg = await m[CANALES.config.actualizar]([{ reproductor: { silenciado: true } }])
    expect(cfg).toMatchObject({ ok: false, error: { codigo: 'ARGUMENTOS_NO_VALIDOS' } })
    expect(JSON.stringify(cfg)).not.toContain('detalle interno')
  })

  it('marcarPreparacionRevisada cierra el aviso de la preparación y devuelve el resumen', async () => {
    const { deps } = crearDeps()
    const m = crearManejadores(deps)
    const r = await m[CANALES.biblioteca.marcarPreparacionRevisada](['x'])
    expect(r.ok).toBe(true)
    expect(deps.biblioteca.marcarPreparacionRevisada).toHaveBeenCalledWith('x')
  })

  it('abrirEnlace llama al navegador solo con enlaces de la lista blanca', async () => {
    const { deps } = crearDeps()
    const m = crearManejadores(deps)
    expect((await m[CANALES.sistema.abrirEnlace](['https://lrclib.net/docs'])).ok).toBe(true)
    expect(deps.abrirExterno).toHaveBeenCalledWith('https://lrclib.net/docs')
  })

  it('textoLegal devuelve el texto y rechaza tipos no válidos', async () => {
    const { deps } = crearDeps()
    const m = crearManejadores(deps)
    expect(await m[CANALES.sistema.textoLegal](['gpl'])).toEqual({ ok: true, valor: 'texto gpl' })
    expect(await m[CANALES.sistema.textoLegal](['terceros'])).toEqual({
      ok: true,
      valor: 'texto terceros'
    })
    for (const mal of [['../LICENSE'], [], ['gpl', 'x'], [1]]) {
      expect(await m[CANALES.sistema.textoLegal](mal)).toMatchObject({
        ok: false,
        error: { codigo: 'ARGUMENTOS_NO_VALIDOS' }
      })
    }
    expect(deps.textoLegal).toHaveBeenCalledTimes(2)
  })

  it('abrirCarpetaDatos delega en main', async () => {
    const { deps } = crearDeps()
    expect(await crearManejadores(deps)[CANALES.sistema.abrirCarpetaDatos]([])).toMatchObject({
      ok: true
    })
    expect(deps.abrirCarpetaDatos).toHaveBeenCalledOnce()
  })

  it('sistema.info devuelve versión, SO y plataforma', async () => {
    const { deps } = crearDeps()
    expect(await crearManejadores(deps)[CANALES.sistema.info]([])).toEqual({
      ok: true,
      valor: {
        version: '1.0.0',
        compilacion: { canal: 'local', numero: null, commit: null },
        so: 'Test 1',
        plataforma: 'linux',
        youtube: true,
        versionSo: '6.1',
        arquitectura: 'x64',
        emulada: false,
        ytdlp: { version: '2026.10.01', ultimaComprobacion: null }
      }
    })
  })
})

describe('runtime y cierre (0036)', () => {
  it('estado, instalar, pausar, detalles y confirmarCierre llegan al servicio', async () => {
    const { deps } = crearDeps()
    const m = crearManejadores(deps)
    expect(await m[CANALES.runtime.estado]([])).toEqual({ ok: true, valor: estadoRt })
    expect(await m[CANALES.runtime.instalar]([])).toEqual({ ok: true, valor: undefined })
    expect(deps.runtime.instalar).toHaveBeenCalledOnce()
    await m[CANALES.runtime.pausar]([])
    expect(deps.runtime.pausar).toHaveBeenCalledOnce()
    expect(await m[CANALES.runtime.detalles]([])).toEqual({ ok: true, valor: 'detalles' })
    await m[CANALES.app.confirmarCierre]([])
    expect(deps.confirmarCierre).toHaveBeenCalledOnce()
  })

  it('app.salir llama a salir() de main y rechaza argumentos', async () => {
    const { deps } = crearDeps()
    const m = crearManejadores(deps)
    expect(await m[CANALES.app.salir]([])).toEqual({ ok: true, valor: undefined })
    expect(deps.salir).toHaveBeenCalledOnce()
    expect(await m[CANALES.app.salir](['x'])).toMatchObject({ ok: false })
    expect(deps.salir).toHaveBeenCalledOnce()
  })

  it('requisitos pasa recalcularEspacio y estimarSeparacion la duración', async () => {
    const { deps } = crearDeps()
    const m = crearManejadores(deps)
    await m[CANALES.runtime.requisitos]([{ recalcularEspacio: true }])
    expect(deps.runtime.requisitos).toHaveBeenCalledWith(true)
    expect(await m[CANALES.runtime.estimarSeparacion]([240000])).toEqual({
      ok: true,
      valor: { min: 1, max: 2, origen: 'estimado' }
    })
    expect(deps.runtime.estimarSeparacion).toHaveBeenCalledWith(240000, undefined)
  })

  it('aceptarYUsarRapido valida el origen (sin "ajustes") y volverACalidad llega al servicio (0057)', async () => {
    const { deps } = crearDeps()
    const m = crearManejadores(deps)
    for (const origen of ['primer_arranque', 'separacion']) {
      expect(await m[CANALES.runtime.aceptarYUsarRapido]([origen])).toEqual({
        ok: true,
        valor: undefined
      })
      expect(deps.runtime.aceptarYUsarRapido).toHaveBeenLastCalledWith(origen)
    }
    for (const mal of [[], ['ajustes'], [1], ['separacion', 'x']]) {
      expect(await m[CANALES.runtime.aceptarYUsarRapido](mal)).toMatchObject({
        ok: false,
        error: { codigo: 'ARGUMENTOS_NO_VALIDOS' }
      })
    }
    expect(deps.runtime.aceptarYUsarRapido).toHaveBeenCalledTimes(2)
    await m[CANALES.runtime.volverACalidad]([])
    await m[CANALES.runtime.cancelarVolverACalidad]([])
    expect(deps.runtime.volverACalidad).toHaveBeenCalledOnce()
    expect(deps.runtime.cancelarVolverACalidad).toHaveBeenCalledOnce()
  })

  it('el error del servicio llega con su código (p. ej. sin oferta vigente)', async () => {
    const { deps } = crearDeps()
    vi.mocked(deps.runtime.aceptarYUsarRapido).mockRejectedValueOnce(
      Object.assign(new Error('sin oferta'), { codigo: 'ARGUMENTOS_NO_VALIDOS' })
    )
    const m = crearManejadores(deps)
    expect(await m[CANALES.runtime.aceptarYUsarRapido](['separacion'])).toMatchObject({
      ok: false,
      error: { codigo: 'ARGUMENTOS_NO_VALIDOS', mensaje: 'sin oferta' }
    })
  })

  it('no hay otra vía de IPC que descargue el modelo Rápido', () => {
    const canales = Object.values(CANALES.runtime) as string[]
    expect(canales.filter((c) => /modelo|rapido|descarg/i.test(c))).toEqual([
      CANALES.runtime.aceptarYUsarRapido
    ])
    // Los modelos de alineación (ADR 0028, 0.2.2) tienen su propio grupo de canales.
    expect(
      Object.keys(CONTRATO).filter(
        (c) => !c.startsWith('alineacion:') && /modelo|descargar/i.test(c)
      )
    ).toEqual([])
  })

  it('rechaza argumentos inválidos sin llamar al servicio', async () => {
    const { deps } = crearDeps()
    const m = crearManejadores(deps)
    const casos: [string, unknown[]][] = [
      [CANALES.runtime.estado, ['sobra']],
      [CANALES.runtime.instalar, [1]],
      [CANALES.runtime.pausar, ['x']],
      [CANALES.runtime.requisitos, []],
      [CANALES.runtime.requisitos, [{}]],
      [CANALES.runtime.requisitos, [{ recalcularEspacio: 'si' }]],
      [CANALES.runtime.requisitos, [{ recalcularEspacio: true, otro: 1 }]],
      [CANALES.runtime.estimarSeparacion, [-1]],
      [CANALES.runtime.estimarSeparacion, ['240000']],
      [CANALES.runtime.estimarSeparacion, [Number.NaN]],
      [CANALES.app.confirmarCierre, ['x']]
    ]
    for (const [canal, args] of casos) {
      const r = await m[canal as keyof typeof m](args)
      expect(r, canal).toMatchObject({ ok: false, error: { codigo: 'ARGUMENTOS_NO_VALIDOS' } })
    }
    expect(deps.runtime.instalar).not.toHaveBeenCalled()
    expect(deps.runtime.pausar).not.toHaveBeenCalled()
    expect(deps.runtime.requisitos).not.toHaveBeenCalled()
    expect(deps.confirmarCierre).not.toHaveBeenCalled()
  })

  it('los canales de runtime y cierre rechazan remitentes ajenos', async () => {
    const { deps } = crearDeps()
    const manejadores = new Map<string, (e: unknown, ...a: unknown[]) => unknown>()
    registrarIpc(
      { handle: (c, f) => void manejadores.set(c, f), removeHandler: () => undefined },
      deps,
      { remitenteValido: (e) => e === 'mio', enviarA: vi.fn() }
    )
    for (const canal of [
      CANALES.runtime.instalar,
      CANALES.runtime.pausar,
      CANALES.runtime.aceptarYUsarRapido,
      CANALES.runtime.volverACalidad,
      CANALES.app.confirmarCierre,
      CANALES.app.salir,
      ...Object.values(CANALES.temas)
    ]) {
      expect(await manejadores.get(canal)?.('ajeno')).toMatchObject({ ok: false })
    }
    expect(deps.runtime.instalar).not.toHaveBeenCalled()
    expect(deps.runtime.aceptarYUsarRapido).not.toHaveBeenCalled()
    expect(deps.runtime.volverACalidad).not.toHaveBeenCalled()
    expect(deps.confirmarCierre).not.toHaveBeenCalled()
    expect(deps.salir).not.toHaveBeenCalled()
  })
})

describe('enlacePermitido', () => {
  it.each([
    ['https://lrclib.net', true],
    ['https://support.apple.com/es-es/108382', true],
    ['http://support.apple.com/es-es/108382', false],
    ['https://support.apple.com/es-es/108383', false],
    ['https://support.apple.com/es-es/1083829', false],
    ['https://support.apple.com/', false],
    ['https://apple.com/es-es/108382', false],
    ['https://lrclib.net/docs', true],
    ['https://github.com/shinobi-karaoke/shinobi-karaoke', true],
    ['https://github.com/shinobi-karaoke/shinobi-karaoke/issues/new', true],
    ['https://github.com/shinobi-karaoke/shinobi-karaoke-falso', false],
    ['https://github.com/otro/repo', false],
    ['http://lrclib.net', false],
    ['https://lrclib.net.evil.com', false],
    ['https://user:pw@lrclib.net', false],
    ['https://lrclib.net:8443/', false],
    ['javascript:alert(1)', false],
    ['no es url', false]
  ])('%s -> %s', (url, esperado) => {
    expect(enlacePermitido(url)).toBe(esperado)
  })
})

describe('registrarIpc', () => {
  function ipcFalso() {
    const manejadores = new Map<string, (e: unknown, ...a: unknown[]) => unknown>()
    const ipc: IpcMainLike = {
      handle: (c, f) => void manejadores.set(c, f),
      removeHandler: (c) => void manejadores.delete(c)
    }
    return { ipc, manejadores }
  }

  it('valida remitente y ventana de picos antes de delegar al servicio', async () => {
    const { deps } = crearDeps()
    const { ipc, manejadores } = ipcFalso()
    const id = '5eed0000-0000-4000-8000-000000000001'
    const estado = { estado: 'lista' as const, generacion: 'a'.repeat(64) }
    const lectura = {
      generacion: estado.generacion,
      primerBloque: 0,
      pasoMs: 10,
      bytes: new Uint8Array(4)
    }
    const leer = vi.fn(async () => lectura)
    const solicitar = vi.fn(async () => estado)
    registrarIpc(
      ipc,
      { ...deps, picos: { leer, solicitar, duranteCambio: (_id, cambiar) => cambiar() } },
      { remitenteValido: (e) => e === 'mio', enviarA: vi.fn() }
    )
    const pedir = manejadores.get(CANALES.picos.solicitar)!
    const ventana = manejadores.get(CANALES.picos.leer)!
    const peticion = { cancionId: id, inicioMs: 0, finMs: 100, presupuesto: 4096 }
    const error = { ok: false, error: { codigo: 'ARGUMENTOS_NO_VALIDOS' } }

    expect(await pedir('ajeno', id)).toMatchObject(error)
    expect(await pedir('mio', '../voz.flac')).toMatchObject(error)
    expect(await ventana('ajeno', peticion)).toMatchObject(error)
    for (const extra of [
      { presupuesto: 4097 },
      { inicioMs: -1 },
      { finMs: 0 },
      { ruta: 'voz.flac' }
    ]) {
      expect(await ventana('mio', { ...peticion, ...extra })).toMatchObject(error)
    }
    expect(leer).not.toHaveBeenCalled()
    expect(solicitar).not.toHaveBeenCalled()
    expect(await pedir('mio', id, true)).toEqual({ ok: true, valor: estado })
    expect(solicitar).toHaveBeenCalledWith(id, true)
    expect(await ventana('mio', peticion)).toEqual({ ok: true, valor: lectura })
    expect(leer).toHaveBeenCalledWith(peticion)
  })

  it('registra los canales, rechaza remitentes ajenos y difunde eventos con URL de medios', async () => {
    const {
      deps,
      oyentesCancion,
      oyentesConfig,
      oyentesTrabajo,
      oyentesProgreso,
      oyentesRtProgreso,
      oyentesRtCambio
    } = crearDeps()
    const { ipc, manejadores } = ipcFalso()
    const enviarA = vi.fn()
    const deshacer = registrarIpc(ipc, deps, {
      remitenteValido: (e) => e === 'mio',
      enviarA
    })
    // Cada canal del contrato tiene su manejador, también los de la fase 4.
    expect(manejadores.size).toBe(Object.keys(CONTRATO).length)
    expect(await manejadores.get(CANALES.sistema.info)?.('ajeno')).toMatchObject({ ok: false })
    expect(await manejadores.get(CANALES.sistema.info)?.('mio')).toMatchObject({ ok: true })

    oyentesCancion[0]?.({ id: 'abc', resumen: resumen('abc', '/abs/m.jpg') })
    oyentesCancion[0]?.({ id: 'abc', eliminada: true })
    oyentesConfig[0]?.(configPredeterminada())
    expect(enviarA).toHaveBeenNthCalledWith(1, 'principal', CANALES.eventos.cancion, {
      id: 'abc',
      resumen: expect.objectContaining({ miniatura: 'shinobi-media://abc/fuente/miniatura.jpg' })
    })
    expect(enviarA).toHaveBeenNthCalledWith(2, 'principal', CANALES.eventos.cancion, {
      id: 'abc',
      eliminada: true
    })
    expect(enviarA).toHaveBeenNthCalledWith(
      3,
      'principal',
      CANALES.eventos.config,
      expect.any(Object)
    )
    oyentesTrabajo[0]?.({ id: 't' })
    oyentesProgreso[0]?.({ id: 't', valor: 0.5 })
    expect(enviarA).toHaveBeenNthCalledWith(4, 'principal', CANALES.eventos.trabajo, { id: 't' })
    expect(enviarA).toHaveBeenNthCalledWith(5, 'principal', CANALES.eventos.trabajoProgreso, {
      id: 't',
      valor: 0.5
    })

    oyentesRtProgreso[0]?.({ porcentajeGlobal: 5 })
    oyentesRtCambio[0]?.(estadoRt)
    expect(enviarA).toHaveBeenNthCalledWith(6, 'principal', CANALES.eventos.runtimeProgreso, {
      porcentajeGlobal: 5
    })
    expect(enviarA).toHaveBeenNthCalledWith(7, 'principal', CANALES.eventos.runtimeCambio, estadoRt)

    deshacer()
    expect(manejadores.size).toBe(0)
  })
})

describe('separación (0059)', () => {
  it('sin servicio, separar y estimar responden ERROR_INTERNO; valida los argumentos', async () => {
    const { deps } = crearDeps()
    const m = crearManejadores(deps)
    for (const canal of [CANALES.separacion.separar, CANALES.separacion.estimar]) {
      expect(await m[canal](['abc'])).toEqual({
        ok: false,
        error: { codigo: 'ERROR_INTERNO', mensaje: 'Algo salió mal.' }
      })
      expect(await m[canal]([])).toMatchObject({
        ok: false,
        error: { codigo: 'ARGUMENTOS_NO_VALIDOS' }
      })
    }
  })

  it('con servicio, delega en él', async () => {
    const { deps } = crearDeps()
    const separacion = {
      separar: vi.fn().mockResolvedValue(undefined),
      estimar: vi.fn().mockReturnValue({ min: 5, max: 6, origen: 'estimado' })
    }
    const m = crearManejadores({ ...deps, separacion })
    expect(await m[CANALES.separacion.separar](['abc'])).toEqual({ ok: true, valor: undefined })
    expect(await m[CANALES.separacion.estimar](['abc'])).toEqual({
      ok: true,
      valor: { min: 5, max: 6, origen: 'estimado' }
    })
    expect(separacion.separar).toHaveBeenCalledWith('abc')
  })

  it('letras.*: sin servicio responden ERROR_INTERNO y con servicio delegan', async () => {
    const m = crearManejadores(crearDeps().deps)
    const peticion = { cancionId: 'x', titulo: 'T', artista: '' }
    const r = await m[CANALES.letras.buscar]([peticion])
    expect(r).toMatchObject({ ok: false, error: { codigo: 'ERROR_INTERNO' } })
    expect(await m[CANALES.letras.leerArchivo]([])).toMatchObject({ ok: false })
    expect(await m[CANALES.letras.buscar]([{ ...peticion, titulo: '' }])).toMatchObject({
      error: { codigo: 'ARGUMENTOS_NO_VALIDOS' }
    })
    const buscar = vi.fn().mockResolvedValue({ candidatos: [], instrumental: true })
    const conServicio = crearManejadores({
      ...crearDeps().deps,
      letras: { buscar } as unknown as DependenciasIpc['letras']
    })
    expect(await conServicio[CANALES.letras.buscar]([peticion])).toEqual({
      ok: true,
      valor: { candidatos: [], instrumental: true }
    })
    expect(buscar).toHaveBeenCalledWith(peticion)
  })
})

describe('IPC del editor', () => {
  const sesionId = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
  const peticion: GuardarTiempos = {
    cancionId: 'abc',
    offset_ms: 0,
    tiempos: [{ id: 'l1', inicio_ms: 1200, fin_ms: null, palabras: null }]
  }

  it('rechaza desplazamiento, campos extra y color inválidos antes de llamar al servicio', async () => {
    const { deps } = crearDeps()
    const manejadores = crearManejadores(deps)
    const guardar = manejadores[CANALES.letras.guardarTiempos]
    const error = { ok: false, error: { codigo: 'ARGUMENTOS_NO_VALIDOS' } }
    expect(await guardar([{ ...peticion, offset_ms: 30_001 }, sesionId])).toMatchObject(error)
    expect(await guardar([{ ...peticion, offset_ms: -30_001 }, sesionId])).toMatchObject(error)
    expect(
      await guardar([{ ...peticion, tiempos: [{ ...peticion.tiempos[0], texto: 'x' }] }, sesionId])
    ).toMatchObject(error)
    expect(await guardar([peticion, 'uuid inválido'])).toMatchObject(error)
    const estilo = estiloPredeterminado()
    estilo.letra.color = '#FFF'
    expect(
      await manejadores[CANALES.biblioteca.guardarApariencia](['abc', { modo: 'propio', estilo }])
    ).toMatchObject(error)
    expect(deps.biblioteca.guardarApariencia).not.toHaveBeenCalled()
  })

  it('delega escrituras y cambios de estado y devuelve un resumen seguro', async () => {
    const { deps } = crearDeps()
    const guardarTiempos = vi.fn(async (p: GuardarTiempos) =>
      resumen(p.cancionId, '/ruta/absoluta.jpg')
    )
    const fijarGuardadoPendiente = vi.fn()
    const manejadores = crearManejadores({
      ...deps,
      letras: { guardarTiempos } as unknown as DependenciasIpc['letras'],
      fijarGuardadoPendiente
    })
    const estilo = estiloPredeterminado()
    expect(await manejadores[CANALES.letras.guardarTiempos]([peticion, sesionId])).toMatchObject({
      ok: true,
      valor: { miniatura: 'shinobi-media://abc/fuente/miniatura.jpg' }
    })
    expect(guardarTiempos).toHaveBeenCalledWith(peticion, sesionId)
    expect(
      await manejadores[CANALES.biblioteca.guardarApariencia](['abc', { modo: 'propio', estilo }])
    ).toMatchObject({ ok: true })
    expect(deps.biblioteca.guardarApariencia).toHaveBeenCalledWith('abc', {
      modo: 'propio',
      estilo
    })
    expect(await manejadores[CANALES.biblioteca.marcarLista](['abc'])).toMatchObject({ ok: true })
    expect(deps.biblioteca.marcarLista).toHaveBeenCalledWith('abc')
    expect(await manejadores[CANALES.app.guardadoPendiente]([true])).toMatchObject({ ok: true })
    expect(fijarGuardadoPendiente).toHaveBeenCalledWith(true)
  })

  it('guardarApariencia delega propio, tema y heredar, y rechaza un modo desconocido', async () => {
    const { deps } = crearDeps()
    const manejadores = crearManejadores(deps)
    const guardar = manejadores[CANALES.biblioteca.guardarApariencia]
    const temaId = TEMA_ID
    for (const seleccion of [{ modo: 'tema', temaId }, { modo: 'heredar' }]) {
      expect(await guardar(['abc', seleccion])).toMatchObject({ ok: true })
      expect(deps.biblioteca.guardarApariencia).toHaveBeenLastCalledWith('abc', seleccion)
    }
    expect(await guardar(['abc', { modo: 'otro' }])).toMatchObject({ ok: false })
    expect(await guardar(['abc', { modo: 'tema', temaId: 'no-uuid' }])).toMatchObject({ ok: false })
    expect(deps.biblioteca.guardarApariencia).toHaveBeenCalledTimes(2)
  })

  it('los canales temas.* validan argumentos, delegan en el servicio y sin servicio dan ERROR_INTERNO', async () => {
    const { deps } = crearDeps()
    const manejadores = crearManejadores(deps)
    const ficha = '7c1e5b9a-2d4f-4a63-8b0e-9f1a3c5d7e21'
    const op = { tipo: 'borrar', temaId: TEMA_ID }
    expect(await manejadores[CANALES.temas.catalogo]([])).toMatchObject({ ok: true })
    expect(await manejadores[CANALES.temas.previsualizar]([op])).toMatchObject({ ok: true })
    expect(await manejadores[CANALES.temas.ejecutar]([op, ficha])).toMatchObject({ ok: true })
    expect(deps.temas.ejecutar).toHaveBeenCalledWith(op, ficha)
    const estilo = estiloPredeterminado()
    expect(await manejadores[CANALES.temas.crear]([{ nombre: 'X', estilo }])).toMatchObject({
      ok: true
    })
    expect(
      await manejadores[CANALES.temas.renombrar]([
        { temaId: TEMA_ID, revisionTema: 1, nombre: 'Y' }
      ])
    ).toMatchObject({ ok: true })
    expect(
      await manejadores[CANALES.temas.duplicar]([{ temaId: TEMA_ID, nombre: 'Z' }])
    ).toMatchObject({ ok: true })
    for (const canal of [
      CANALES.temas.reanudarBorrado,
      CANALES.temas.cancelarBorrado,
      CANALES.temas.descartarAvisoApartado
    ]) {
      expect(await manejadores[canal]([])).toMatchObject({ ok: true })
    }
    // Argumentos inválidos: rechazo de la validación, sin llegar al servicio.
    deps.temas.previsualizar.mockClear()
    expect(await manejadores[CANALES.temas.previsualizar]([{ tipo: 'borrar' }])).toMatchObject({
      ok: false,
      error: { mensaje: 'Los argumentos no son válidos.' }
    })
    expect(await manejadores[CANALES.temas.catalogo]([1])).toMatchObject({
      ok: false,
      error: { mensaje: 'Los argumentos no son válidos.' }
    })
    expect(await manejadores[CANALES.temas.ejecutar]([op, 'no-uuid'])).toMatchObject({ ok: false })
    expect(await manejadores[CANALES.temas.crear]([{ nombre: '', estilo }])).toMatchObject({
      ok: false
    })
    expect(deps.temas.previsualizar).not.toHaveBeenCalled()
    // Sin servicio de temas.
    const sin = crearManejadores({ ...deps, temas: undefined })
    expect(await sin[CANALES.temas.catalogo]([])).toMatchObject({
      ok: false,
      error: { codigo: 'ERROR_INTERNO' }
    })
  })

  it('CONFIRMACION_OBSOLETA lleva el impacto nuevo serializado en detalles', async () => {
    const { deps } = crearDeps()
    const impacto = { ficha: TEMA_ID, afectadas: [] }
    deps.temas.ejecutar.mockRejectedValueOnce(
      Object.assign(new Error('obsoleta'), { codigo: 'CONFIRMACION_OBSOLETA', detalles: impacto })
    )
    const manejadores = crearManejadores(deps)
    const r = (await manejadores[CANALES.temas.ejecutar]([
      { tipo: 'borrar', temaId: TEMA_ID },
      TEMA_ID
    ])) as { ok: false; error: { codigo: string; detalles?: string } }
    expect(r.error.codigo).toBe('CONFIRMACION_OBSOLETA')
    expect(JSON.parse(r.error.detalles ?? 'null')).toEqual(impacto)
  })

  it('config.actualizar acepta biblioteca.agrupar y rechaza valores desconocidos', async () => {
    const { deps } = crearDeps()
    const manejadores = crearManejadores(deps)
    const actualizar = manejadores[CANALES.config.actualizar]
    expect(await actualizar([{ biblioteca: { agrupar: 'album' } }])).toMatchObject({ ok: true })
    expect(deps.config.actualizar).toHaveBeenCalledWith({ biblioteca: { agrupar: 'album' } })
    expect(await actualizar([{ biblioteca: { agrupar: 'x' } }])).toMatchObject({
      ok: false,
      error: { codigo: 'ARGUMENTOS_NO_VALIDOS' }
    })
  })

  it('biblioteca.obtener añade la apariencia resuelta con el catálogo', async () => {
    const { deps } = crearDeps()
    const cancion = lista()
    deps.biblioteca.obtener.mockReturnValueOnce(cancion)
    const manejadores = crearManejadores(deps)
    const r = await manejadores[CANALES.biblioteca.obtener](['abc'])
    expect(deps.biblioteca.resolver).toHaveBeenCalledWith(cancion)
    expect(r).toMatchObject({
      ok: true,
      valor: {
        resuelta: {
          procedencia: 'artista',
          temaId: TEMA_ID,
          temaNombre: 'Neón',
          alHeredar: { procedencia: 'predeterminado' }
        }
      }
    })
  })

  it('propaga errores de la biblioteca y señala un servicio de letras ausente', async () => {
    const { deps } = crearDeps()
    deps.biblioteca.marcarLista.mockRejectedValueOnce(
      new ErrorBiblioteca('ARGUMENTOS_NO_VALIDOS', 'Faltan líneas.')
    )
    const manejadores = crearManejadores(deps)
    expect(await manejadores[CANALES.biblioteca.marcarLista](['abc'])).toMatchObject({
      ok: false,
      error: { codigo: 'ARGUMENTOS_NO_VALIDOS' }
    })
    expect(await manejadores[CANALES.letras.guardarTiempos]([peticion, sesionId])).toMatchObject({
      ok: false,
      error: { codigo: 'ERROR_INTERNO' }
    })
  })
})
