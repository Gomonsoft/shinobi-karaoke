import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import { CANALES } from '../shared/canales'
import type { ApiShinobi, RespuestaIpc } from '../shared/ipc'

/** Invoca un canal; si main responde con error, la promesa rechaza con `{ codigo, mensaje }`. */
async function invocar<T>(canal: string, ...args: unknown[]): Promise<T> {
  let respuesta: RespuestaIpc<T>
  try {
    respuesta = (await ipcRenderer.invoke(canal, ...args)) as RespuestaIpc<T>
  } catch {
    throw { codigo: 'ERROR_INTERNO', mensaje: 'Algo salió mal.' }
  }
  if (respuesta.ok) return respuesta.valor
  const { codigo, mensaje, detalles } = respuesta.error
  throw detalles === undefined ? { codigo, mensaje } : { codigo, mensaje, detalles }
}

/** Suscripción que no filtra el objeto `event` de Electron al renderer. */
function suscribir<T>(canal: string, cb: (carga: T) => void): () => void {
  const oyente = (_evento: IpcRendererEvent, carga: T): void => cb(carga)
  ipcRenderer.on(canal, oyente)
  return () => {
    ipcRenderer.removeListener(canal, oyente)
  }
}

const api: ApiShinobi = {
  biblioteca: {
    listar: () => invocar(CANALES.biblioteca.listar),
    obtener: (id) => invocar(CANALES.biblioteca.obtener, id),
    actualizarMetadatos: (id, metadatos) =>
      invocar(CANALES.biblioteca.actualizarMetadatos, id, metadatos),
    guardarApariencia: (id, seleccion) =>
      invocar(CANALES.biblioteca.guardarApariencia, id, seleccion),
    marcarLista: (id, opciones) => invocar(CANALES.biblioteca.marcarLista, id, opciones),
    comprobarPistas: (id) => invocar(CANALES.biblioteca.comprobarPistas, id),
    recuentoRevision: (id) => invocar(CANALES.biblioteca.recuentoRevision, id),
    volverABorrador: (id) => invocar(CANALES.biblioteca.volverABorrador, id),
    marcarPreparacionRevisada: (id) => invocar(CANALES.biblioteca.marcarPreparacionRevisada, id),
    eliminar: (id) => invocar(CANALES.biblioteca.eliminar, id),
    mostrarEnCarpeta: (id) => invocar(CANALES.biblioteca.mostrarEnCarpeta, id),
    valoresDatos: () => invocar(CANALES.biblioteca.valoresDatos),
    buscarEnLetra: (texto) => invocar(CANALES.biblioteca.buscarEnLetra, texto),
    editarDatosVarias: {
      previsualizar: (peticion) =>
        invocar(CANALES.biblioteca.editarDatosVariasPrevisualizar, peticion),
      ejecutar: (peticion) => invocar(CANALES.biblioteca.editarDatosVariasEjecutar, peticion)
    },
    eliminarVarias: {
      previsualizar: (ids) => invocar(CANALES.biblioteca.eliminarVariasPrevisualizar, { ids }),
      ejecutar: (ids, version) =>
        invocar(CANALES.biblioteca.eliminarVariasEjecutar, { ids, version })
    },
    alProgresoLote: (cb) => suscribir(CANALES.eventos.bibliotecaProgresoLote, cb)
  },
  temas: {
    catalogo: () => invocar(CANALES.temas.catalogo),
    previsualizar: (op) => invocar(CANALES.temas.previsualizar, op),
    ejecutar: (op, ficha) => invocar(CANALES.temas.ejecutar, op, ficha),
    crear: (tema) => invocar(CANALES.temas.crear, tema),
    renombrar: (cambio) => invocar(CANALES.temas.renombrar, cambio),
    duplicar: (peticion) => invocar(CANALES.temas.duplicar, peticion),
    reanudarBorrado: () => invocar(CANALES.temas.reanudarBorrado),
    cancelarBorrado: () => invocar(CANALES.temas.cancelarBorrado),
    descartarAvisoApartado: () => invocar(CANALES.temas.descartarAvisoApartado),
    alProgreso: (cb) => suscribir(CANALES.eventos.temasProgreso, cb)
  },
  ventana: {
    modoReproductor: (activo) => invocar(CANALES.ventana.modoReproductor, activo),
    fijarPantallaCompleta: (activa) => invocar(CANALES.ventana.fijarPantallaCompleta, activa),
    estaEnPantallaCompleta: () => invocar(CANALES.ventana.estaEnPantallaCompleta),
    evitarReposo: (activo) => invocar(CANALES.ventana.evitarReposo, activo),
    alCambiarPantallaCompleta: (cb) => suscribir(CANALES.eventos.pantallaCompleta, cb)
  },
  pantallas: {
    listar: () => invocar(CANALES.pantallas.listar)
  },
  sesion: {
    estado: () => invocar(CANALES.sesion.estado),
    abrir: (peticion) => invocar(CANALES.sesion.abrir, peticion),
    mostrar: () => invocar(CANALES.sesion.mostrar),
    moverAPantalla: (pantallaId) => invocar(CANALES.sesion.moverAPantalla, { pantallaId }),
    fijarPantallaCompleta: (activa) => invocar(CANALES.sesion.fijarPantallaCompleta, activa),
    transporte: (accion, entradaId) => invocar(CANALES.sesion.transporte, { accion, entradaId }),
    siguiente: (desdeEntradaId) => invocar(CANALES.sesion.siguiente, { desdeEntradaId }),
    empezar: (candidataId) => invocar(CANALES.sesion.empezar, { candidataId }),
    detenerTransicion: (transicionId) =>
      invocar(CANALES.sesion.detenerTransicion, { transicionId }),
    repetir: (entradaId) => invocar(CANALES.sesion.repetir, { entradaId }),
    forzarCierre: () => invocar(CANALES.sesion.forzarCierre),
    solicitarCierre: () => invocar(CANALES.sesion.solicitarCierre),
    confirmarCierre: (cola, revision) =>
      invocar(CANALES.sesion.confirmarCierre, { cola, revision }),
    cancelarCierre: () => invocar(CANALES.sesion.cancelarCierre)
  },
  cola: {
    agregar: (cancionId, donde) => invocar(CANALES.cola.agregar, { cancionId, donde }),
    mover: (entradaId, antesDe) => invocar(CANALES.cola.mover, { entradaId, antesDe }),
    quitar: (entradaId) => invocar(CANALES.cola.quitar, { entradaId }),
    agregarVarias: (ids) => invocar(CANALES.cola.agregarVarias, { ids }),
    quitarVarias: (entradaIds) => invocar(CANALES.cola.quitarVarias, { entradaIds }),
    vaciar: (contexto) => invocar(CANALES.cola.vaciar, { contexto })
  },
  exportacion: {
    perfiles: () => invocar(CANALES.exportacion.perfiles),
    estimar: (peticion) => invocar(CANALES.exportacion.estimar, peticion),
    destinoPropuesto: (peticion) => invocar(CANALES.exportacion.destinoPropuesto, peticion),
    elegirDestino: (destinoId) => invocar(CANALES.exportacion.elegirDestino, { destinoId }),
    iniciar: (peticion) => invocar(CANALES.exportacion.iniciar, peticion),
    cancelar: (trabajoId) => invocar(CANALES.exportacion.cancelar, { trabajoId }),
    estado: () => invocar(CANALES.exportacion.estado),
    mostrarEnCarpeta: (referencia) => invocar(CANALES.exportacion.mostrarEnCarpeta, referencia),
    avisosPendientes: () => invocar(CANALES.exportacion.avisosPendientes),
    alAviso: (cb) => suscribir(CANALES.eventos.exportacionAviso, cb),
    alCambiar: (cb) => suscribir(CANALES.eventos.exportacionCambio, cb),
    alProgreso: (cb) => suscribir(CANALES.eventos.exportacionProgreso, cb),
    destinoCarpeta: (desdeCarpetaId) =>
      invocar(
        CANALES.exportacion.destinoCarpeta,
        desdeCarpetaId === undefined ? {} : { desdeCarpetaId }
      ),
    iniciarLote: (peticion) => invocar(CANALES.exportacion.iniciarLote, peticion),
    previsualizarLote: (peticion) => invocar(CANALES.exportacion.previsualizarLote, peticion),
    mostrarCarpetaLote: (loteId) => invocar(CANALES.exportacion.mostrarCarpetaLote, { loteId }),
    cancelarLote: (loteId) => invocar(CANALES.exportacion.cancelarLote, { loteId }),
    reintentarLote: (loteId) => invocar(CANALES.exportacion.reintentarLote, { loteId })
  },
  actualizaciones: {
    estado: () => invocar(CANALES.actualizaciones.estado),
    comprobar: () => invocar(CANALES.actualizaciones.comprobar),
    marcarVista: (version) => invocar(CANALES.actualizaciones.marcarVista, { version }),
    alCambiar: (cb) => suscribir(CANALES.eventos.actualizacionesCambio, cb)
  },
  preparacion: {
    previsualizar: (ids) => invocar(CANALES.preparacion.previsualizar, { ids }),
    preparar: (ids, opciones) =>
      opciones
        ? invocar(CANALES.preparacion.preparar, { ids }, opciones)
        : invocar(CANALES.preparacion.preparar, { ids }),
    pausar: () => invocar(CANALES.preparacion.pausar),
    reanudar: () => invocar(CANALES.preparacion.reanudar),
    reintentarFallidas: () => invocar(CANALES.preparacion.reintentarFallidas),
    tanda: () => invocar(CANALES.preparacion.tanda),
    cancelar: (id) => invocar(CANALES.preparacion.cancelar, { id }),
    alCambiar: (cb) => suscribir(CANALES.eventos.preparacionCambio, cb),
    alTanda: (cb) => suscribir(CANALES.eventos.preparacionTanda, cb),
    alReanudar: (cb) => suscribir(CANALES.eventos.preparacionReanudada, cb),
    alAbrirResultado: (cb) => suscribir(CANALES.eventos.abrirResultadoPreparacion, cb)
  },
  copias: {
    exportarCanciones: (peticion) => invocar(CANALES.copias.exportarCanciones, peticion),
    exportarBiblioteca: (peticion) => invocar(CANALES.copias.exportarBiblioteca, peticion),
    destinoPropuesto: (peticion) => invocar(CANALES.copias.destinoPropuesto, peticion),
    elegirDestino: (destinoId) => invocar(CANALES.copias.elegirDestino, { destinoId }),
    elegirOrigen: () => invocar(CANALES.copias.elegirOrigen),
    leer: (origenId) => invocar(CANALES.copias.leer, { origenId }),
    importar: (peticion) => invocar(CANALES.copias.importar, peticion),
    origenDeArchivo: (archivo) =>
      invocar(CANALES.copias.origenDesdeRuta, { ruta: webUtils.getPathForFile(archivo) }),
    cancelar: (trabajoId) => invocar(CANALES.copias.cancelar, { trabajoId }),
    alCambiar: (cb) => suscribir(CANALES.eventos.copiasCambio, cb),
    alProgreso: (cb) => suscribir(CANALES.eventos.copiasProgreso, cb)
  },
  almacenamiento: {
    estado: () => invocar(CANALES.almacenamiento.estado),
    liberar: () => invocar(CANALES.almacenamiento.liberar),
    detener: () => invocar(CANALES.almacenamiento.detener),
    alCambiar: (cb) => suscribir(CANALES.eventos.almacenamientoCambio, cb)
  },
  alineacion: {
    estado: () => invocar(CANALES.alineacion.estado),
    descargarModelo: (idioma) => invocar(CANALES.alineacion.descargarModelo, { idioma }),
    cancelarDescarga: (idioma) => invocar(CANALES.alineacion.cancelarDescarga, { idioma }),
    quitarModelo: (idioma) => invocar(CANALES.alineacion.quitarModelo, { idioma }),
    previsualizar: (peticion) => invocar(CANALES.alineacion.previsualizar, peticion),
    alinear: (peticion) => invocar(CANALES.alineacion.alinear, peticion),
    cancelar: (trabajoId) => invocar(CANALES.alineacion.cancelar, { trabajoId }),
    alProgreso: (cb) => suscribir(CANALES.eventos.alineacionProgreso, cb),
    alResultado: (cb) => suscribir(CANALES.eventos.alineacionResultado, cb)
  },
  trabajos: {
    listar: () => invocar(CANALES.trabajos.listar),
    cancelar: (id) => invocar(CANALES.trabajos.cancelar, id),
    hayPendientes: () => invocar(CANALES.trabajos.hayPendientes),
    alCambiar: (cb) => suscribir(CANALES.eventos.trabajo, cb),
    alProgreso: (cb) => suscribir(CANALES.eventos.trabajoProgreso, cb)
  },
  separacion: {
    separar: (cancionId) => invocar(CANALES.separacion.separar, cancionId),
    estimar: (cancionId) => invocar(CANALES.separacion.estimar, cancionId)
  },
  picos: {
    solicitar: (id, reintentar) => invocar(CANALES.picos.solicitar, id, reintentar),
    leer: (peticion) => invocar(CANALES.picos.leer, peticion)
  },
  letras: {
    buscar: (peticion) => invocar(CANALES.letras.buscar, peticion),
    guardar: (letra) => invocar(CANALES.letras.guardar, letra),
    editarTexto: (peticion) => invocar(CANALES.letras.editarTexto, peticion),
    editarTextoLinea: (peticion, sesionId) =>
      invocar(CANALES.letras.editarTextoLinea, peticion, sesionId),
    guardarTiempos: (peticion, sesionId) =>
      invocar(CANALES.letras.guardarTiempos, peticion, sesionId),
    abrirEdicion: (id) => invocar(CANALES.letras.abrirEdicion, id),
    cerrarEdicion: (sesionId) => invocar(CANALES.letras.cerrarEdicion, sesionId),
    leerArchivo: () => invocar(CANALES.letras.leerArchivo),
    candidatoPorId: (cancionId, lrclibId) =>
      invocar(CANALES.letras.candidatoPorId, { cancionId, lrclibId }),
    exportarLrc: (cancionId) => invocar(CANALES.letras.exportarLrc, { cancionId }),
    exportarLrcVarias: (ids) => invocar(CANALES.letras.exportarLrcVarias, { ids }),
    mostrarEnCarpeta: (ubicacionId) => invocar(CANALES.letras.mostrarEnCarpeta, { ubicacionId }),
    alEncaje: (cb) => suscribir(CANALES.eventos.letrasEncaje, cb)
  },
  config: {
    obtener: () => invocar(CANALES.config.obtener),
    actualizar: (parcial) => invocar(CANALES.config.actualizar, parcial)
  },
  sistema: {
    info: () => invocar(CANALES.sistema.info),
    abrirEnlace: (url) => invocar(CANALES.sistema.abrirEnlace, url),
    textoLegal: (tipo) => invocar(CANALES.sistema.textoLegal, tipo),
    abrirCarpetaDatos: () => invocar(CANALES.sistema.abrirCarpetaDatos),
    elegirArchivoAudio: () => invocar(CANALES.sistema.elegirArchivoAudio)
  },
  fuente: {
    importarArchivo: (entrada) => invocar(CANALES.fuente.importarArchivo, entrada),
    cancelarImportacion: (id) =>
      id === undefined
        ? invocar(CANALES.fuente.cancelarImportacion)
        : invocar(CANALES.fuente.cancelarImportacion, id),
    confirmarArchivo: (id, metadatos, opciones) =>
      opciones === undefined
        ? invocar(CANALES.fuente.confirmarArchivo, id, metadatos)
        : invocar(CANALES.fuente.confirmarArchivo, id, metadatos, opciones),
    descartarImportacion: (id) => invocar(CANALES.fuente.descartarImportacion, id),
    infoYoutube: (url) => invocar(CANALES.fuente.infoYoutube, url),
    cancelarInfo: (id) =>
      id === undefined
        ? invocar(CANALES.fuente.cancelarInfo)
        : invocar(CANALES.fuente.cancelarInfo, id),
    confirmarYoutube: (id, metadatos, opciones) =>
      opciones === undefined
        ? invocar(CANALES.fuente.confirmarYoutube, id, metadatos)
        : invocar(CANALES.fuente.confirmarYoutube, id, metadatos, opciones),
    reintentar: (id) => invocar(CANALES.fuente.reintentar, id),
    leerArchivos: (rutas) =>
      invocar(CANALES.fuente.leerArchivos, rutas === undefined ? {} : { rutas }),
    leerCarpeta: (ruta) => invocar(CANALES.fuente.leerCarpeta, ruta === undefined ? {} : { ruta }),
    infoLista: (url) => invocar(CANALES.fuente.infoLista, { url }),
    lote: (lote) => invocar(CANALES.fuente.lote, lote),
    espacioLibre: () => invocar(CANALES.fuente.espacioLibre)
  },
  runtime: {
    estado: () => invocar(CANALES.runtime.estado),
    requisitos: (opciones) => invocar(CANALES.runtime.requisitos, opciones),
    instalar: () => invocar(CANALES.runtime.instalar),
    pausar: () => invocar(CANALES.runtime.pausar),
    detalles: () => invocar(CANALES.runtime.detalles),
    estimarSeparacion: (duracionMs, modelo) =>
      invocar(CANALES.runtime.estimarSeparacion, duracionMs, modelo),
    aceptarYUsarRapido: (origen) => invocar(CANALES.runtime.aceptarYUsarRapido, origen),
    volverACalidad: () => invocar(CANALES.runtime.volverACalidad),
    cancelarVolverACalidad: () => invocar(CANALES.runtime.cancelarVolverACalidad),
    alProgreso: (cb) => suscribir(CANALES.eventos.runtimeProgreso, cb),
    alCambiar: (cb) => suscribir(CANALES.eventos.runtimeCambio, cb)
  },
  app: {
    guardadoPendiente: (pendiente) => invocar(CANALES.app.guardadoPendiente, pendiente),
    registrarError: (error) => invocar(CANALES.app.registrarError, error),
    confirmarCierre: () => invocar(CANALES.app.confirmarCierre),
    salir: () => invocar(CANALES.app.salir),
    solicitudCierrePendiente: () => invocar(CANALES.app.solicitudCierrePendiente),
    alSolicitudCierre: (cb) => suscribir(CANALES.eventos.solicitudCierre, cb)
  },
  avisos: {
    alAviso: (cb) => suscribir(CANALES.eventos.avisoTrabajo, cb),
    alAbrirCancion: (cb) => suscribir(CANALES.eventos.abrirCancion, cb)
  },
  alCambiarCancion: (cb) => suscribir(CANALES.eventos.cancion, cb),
  alCambiarConfig: (cb) => suscribir(CANALES.eventos.config, cb),
  alCambiarTemas: (cb) => suscribir(CANALES.eventos.temasCambiado, cb),
  alCambiarSesion: (cb) => suscribir(CANALES.eventos.sesionEstado, cb),
  alPosicionSesion: (cb) => suscribir(CANALES.eventos.sesionPosicion, cb),
  alCambiarPantallas: (cb) => suscribir(CANALES.eventos.pantallasCambiadas, cb),
  alCambiarEstadoInfo: (cb) => suscribir(CANALES.eventos.estadoInfo, cb),
  alAccionMenu: (cb) => suscribir(CANALES.eventos.menu, cb),
  rutaDeArchivo: (archivo) => webUtils.getPathForFile(archivo)
}

contextBridge.exposeInMainWorld('shinobi', api)
