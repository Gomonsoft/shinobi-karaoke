import { CircleAlert, CircleX, ListChecks, type LucideIcon } from 'lucide-react'
import { MenuContextual } from '../../componentes/MenuContextual'
import { BUS } from './textosBuscador'
import { BIB_PREP, type CasillaBandeja } from './textosPreparacion'

const CASILLAS: { id: CasillaBandeja; icono: LucideIcon; texto: (n: number) => string }[] = [
  { id: 'revisar', icono: ListChecks, texto: BIB_PREP.bandeja.revisar },
  { id: 'letra', icono: CircleAlert, texto: BIB_PREP.bandeja.letra },
  { id: 'error', icono: CircleX, texto: BIB_PREP.bandeja.error }
]

interface Props {
  cuentas: Record<CasillaBandeja, number>
  activa: CasillaBandeja | null
  alAlternar(casilla: CasillaBandeja): void
}

/**
 * «Pendientes de ti» (docs/ux/02 · Feature 5 y propuesta 045): menú con las casillas que tienen 1 o
 * más canciones. Con una activa, el botón la nombra; sin ninguna canción pendiente, no existe.
 */
export function BandejaPendientes({ cuentas, activa, alAlternar }: Props) {
  const visibles = CASILLAS.filter((c) => cuentas[c.id] > 0)
  if (visibles.length === 0) return null
  const elegida = visibles.find((c) => c.id === activa)
  return (
    <MenuContextual
      etiqueta={BIB_PREP.bandeja.titulo}
      textoBoton={
        elegida
          ? elegida.texto(cuentas[elegida.id])
          : BUS.pendientes(visibles.reduce((n, c) => n + cuentas[c.id], 0))
      }
      items={visibles.map((c) => ({
        id: c.id,
        etiqueta: c.texto(cuentas[c.id]),
        icono: c.icono,
        marcado: activa === c.id,
        alSeleccionar: () => alAlternar(c.id)
      }))}
    />
  )
}
