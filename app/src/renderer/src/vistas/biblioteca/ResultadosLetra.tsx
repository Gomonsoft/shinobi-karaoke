import { useId, useState } from 'react'
import { estiloPredeterminado } from '@shared/estilo'
import type { CoincidenciaLetraIpc, ResumenCancionIpc } from '@shared/ipc'
import { Boton } from '../../componentes/Boton'
import { fondoCss } from '../../karaoke/estiloCss'
import { useSesion } from '../../sesion/ProveedorSesion'
import { BIB_COLA, EDI_BLOQUEO } from '../../sesion/textos'
import { useAccionBloqueable } from '../../sesion/useAccionBloqueable'
import type { AccionesTarjeta } from './TarjetaCancion'
import { continuaHaciaEdicion, datosDeTarjeta, tituloDeTarjeta, usaMiniatura } from './tarjeta'
import { BIB_PREP } from './textosPreparacion'
import { BUS } from './textosBuscador'
import estilos from './biblioteca.module.css'

/** Filas que se pintan antes de pedir el resto. */
export const FILAS_LETRA = 30

export interface ResultadoLetra {
  resumen: ResumenCancionIpc
  coincidencia: CoincidenciaLetraIpc
}

interface Props {
  resultados: ResultadoLetra[]
  acciones: AccionesTarjeta
}

function Fila({ resultado, acciones }: { resultado: ResultadoLetra; acciones: AccionesTarjeta }) {
  const { resumen: r, coincidencia: c } = resultado
  const { haySesion } = useSesion()
  const bloqueo = useAccionBloqueable()
  const titulo = tituloDeTarjeta(r)
  const lista = r.estado === 'lista'
  const revisar = datosDeTarjeta(r).accion === 'revisar'
  const bloqueada = !lista && bloqueo.bloqueada && continuaHaciaEdicion(r)
  const accion = lista
    ? haySesion
      ? BIB_COLA.boton
      : 'Reproducir'
    : revisar
      ? BIB_PREP.accion.revisar
      : 'Continuar'
  const alPulsar = () => {
    if (lista) {
      if (haySesion) acciones.agregarAlFinal(r.id)
      else acciones.reproducir(r.id)
      return
    }
    const seguir = () => (revisar ? acciones.revisar(r.id) : acciones.continuar(r.id))
    if (bloqueada) bloqueo.intentar(seguir)
    else seguir()
  }
  return (
    <li>
      <button
        type="button"
        className={estilos.filaLetra}
        data-letra={r.id}
        aria-label={`${accion} «${titulo}»${r.artista ? `, ${r.artista}` : ''}: «${c.verso}»${bloqueada ? EDI_BLOQUEO.aria : ''}`}
        aria-disabled={bloqueada || undefined}
        onClick={alPulsar}
      >
        <span
          className={estilos.miniLetra}
          style={{
            background: fondoCss((r.estilo ?? estiloPredeterminado()).fondo),
            ...(usaMiniatura(r) ? { backgroundImage: `url("${r.miniatura}")` } : null)
          }}
        />
        <span className={estilos.datosLetra}>
          <span className={estilos.tituloLetra}>{titulo}</span>
          <span className={`t-pequeno ${estilos.artistaLetra}`}>{r.artista}</span>
        </span>
        <span className={estilos.versoLetra}>
          {c.verso.slice(0, c.desde)}
          <mark>{c.verso.slice(c.desde, c.hasta)}</mark>
          {c.verso.slice(c.hasta)}
        </span>
        <span className={`t-pequeno ${estilos.accionLetra}`}>
          {accion}
          {bloqueada && bloqueo.candado}
        </span>
      </button>
    </li>
  )
}

/** «En la letra» (docs/ux/02 · propuesta 045): canciones que solo coinciden por un verso. */
export function ResultadosLetra({ resultados, acciones }: Props) {
  const idTitulo = useId()
  const [todas, setTodas] = useState(false)
  if (resultados.length === 0) return null
  const filas = todas ? resultados : resultados.slice(0, FILAS_LETRA)
  return (
    <section aria-labelledby={idTitulo} className={estilos.seccionLetra}>
      <h2 id={idTitulo} className="t-subtitulo">
        {BUS.letraTitulo(resultados.length)}
      </h2>
      <ul className={estilos.listaLetra}>
        {filas.map((r) => (
          <Fila key={r.resumen.id} resultado={r} acciones={acciones} />
        ))}
      </ul>
      {filas.length < resultados.length && (
        <Boton variante="fantasma" onClick={() => setTodas(true)}>
          {BUS.letraTodas(resultados.length)}
        </Boton>
      )}
    </section>
  )
}
