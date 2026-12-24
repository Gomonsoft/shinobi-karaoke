import { forwardRef, useState, useTransition } from 'react'
import { Search, X } from 'lucide-react'
import { Icono } from '../../componentes/Icono'
import { esMac } from '../editor/silencios/textos'
import { BUS } from './textosBuscador'
import estilos from './biblioteca.module.css'

interface Props {
  /** Texto que ya filtra la rejilla. El campo guarda el suyo para no esperar a que se redibuje. */
  valor: string
  /** Cambia cuando la vista fija `valor` por su cuenta (p. ej. «Borrar búsqueda»). */
  reinicio: number
  /** Canciones de la rejilla y total; solo se ven con texto. */
  visibles: number
  total: number
  alCambiar(texto: string): void
}

/** Buscador de la Biblioteca: vive en el centro de la barra de la app (docs/ux/02 · propuesta 045). */
export const Buscador = forwardRef<HTMLInputElement, Props>(function Buscador(
  { valor, reinicio, visibles, total, alCambiar },
  ref
) {
  const [texto, setTexto] = useState(valor)
  const [visto, setVisto] = useState(reinicio)
  const [, enSegundoPlano] = useTransition()
  if (visto !== reinicio) {
    setVisto(reinicio)
    setTexto(valor)
  }
  // Con cientos de tarjetas, filtrar tarda más que una pulsación: la rejilla va por detrás del campo.
  const cambiar = (t: string) => {
    setTexto(t)
    enSegundoPlano(() => alCambiar(t))
  }
  return (
    <div className={estilos.busqueda}>
      <Icono icono={Search} tamano={16} className={estilos.busquedaIcono} />
      <input
        ref={ref}
        type="search"
        className={estilos.campoBusqueda}
        placeholder={BUS.campo}
        aria-label={BUS.campo}
        aria-keyshortcuts={esMac() ? 'Meta+F' : 'Control+F'}
        value={texto}
        onChange={(e) => cambiar(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && texto !== '') {
            e.preventDefault()
            e.stopPropagation()
            cambiar('')
          }
        }}
      />
      {texto === '' ? (
        <span className={`t-pequeno ${estilos.busquedaFin} ${estilos.busquedaAtajo}`} aria-hidden>
          {esMac() ? '⌘ F' : 'Ctrl+F'}
        </span>
      ) : (
        <span className={estilos.busquedaFin}>
          {texto.trim() !== '' && (
            <span className="t-pequeno" title={BUS.recuentoAria(visibles, total)}>
              {BUS.recuento(visibles, total)}
            </span>
          )}
          <button
            type="button"
            className={estilos.busquedaVaciar}
            aria-label={BUS.vaciar}
            onClick={(e) => {
              cambiar('')
              e.currentTarget.closest('div')?.querySelector('input')?.focus()
            }}
          >
            <Icono icono={X} tamano={16} />
          </button>
        </span>
      )}
    </div>
  )
})
