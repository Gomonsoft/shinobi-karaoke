import { useEffect, useState } from 'react'
import { MAX_BUSQUEDA_LETRA, consultaDeLetra } from '@shared/busqueda'
import type { CoincidenciaLetraIpc, ResumenCancionIpc } from '@shared/ipc'

/** Espera tras la última tecla antes de preguntar a main. */
export const RETRASO_LETRA_MS = 150
const NADA: CoincidenciaLetraIpc[] = []

/**
 * Coincidencias en la letra de lo escrito. Una respuesta de una consulta anterior se descarta, y las
 * coincidencias viejas no se enseñan con un texto nuevo. Se repite si cambia la biblioteca.
 */
export function useBusquedaLetra(
  busqueda: string,
  canciones: ResumenCancionIpc[]
): { buscando: boolean; coincidencias: CoincidenciaLetraIpc[] } {
  const consulta = consultaDeLetra(busqueda)
  const [r, setR] = useState<{ consulta: string; lista: CoincidenciaLetraIpc[] } | null>(null)
  useEffect(() => {
    if (consulta === null) return
    let vigente = true
    const plazo = setTimeout(() => {
      window.shinobi.biblioteca.buscarEnLetra(consulta.slice(0, MAX_BUSQUEDA_LETRA)).then(
        (lista) => vigente && setR({ consulta, lista }),
        () => vigente && setR({ consulta, lista: NADA })
      )
    }, RETRASO_LETRA_MS)
    return () => {
      vigente = false
      clearTimeout(plazo)
    }
  }, [consulta, canciones])
  if (consulta === null) return { buscando: false, coincidencias: NADA }
  const vale = r?.consulta === consulta
  return { buscando: !vale, coincidencias: vale ? r.lista : NADA }
}
