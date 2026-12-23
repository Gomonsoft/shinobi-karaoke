import { useCallback, useEffect, useId, useState } from 'react'
import type { EstadoAlmacenamientoIpc, ProcesoAlmacenamientoIpc } from '@shared/ipc'
import { BarraProgreso } from '../../componentes/BarraProgreso'
import { Boton } from '../../componentes/Boton'
import { Dialogo } from '../../componentes/Dialogo'
import { formatearTamano, formatearTiempoEstimado } from '../../exportacion/dialogo/textos'
import { abrirExportarPaquete } from '../biblioteca/paquete/almacen'
import estilos from './ajustes.module.css'
import { AJALM } from './textosAlmacenamiento'

/** Segundos de conversión por minuto de canción (medido en Windows, tres pistas). */
const SEGUNDOS_POR_MINUTO = 2.5

function textoFinal(p: ProcesoAlmacenamientoIpc): string {
  const x = formatearTamano(p.liberados)
  if (p.estado === 'terminado') return AJALM.fin(p.liberados > 0 ? x : '0 MB')
  if (p.estado === 'detenido') return AJALM.detenido(p.liberados > 0 ? x : '0 MB')
  return p.estado === 'espacio' ? AJALM.espacio : AJALM.error
}

/** Sección «Almacenamiento» (docs/ux/08 · 0.2.3.1): lo que ocupan las canciones y «Liberar espacio». */
export function AlmacenamientoAjustes() {
  const idTitulo = useId()
  const [estado, setEstado] = useState<EstadoAlmacenamientoIpc | null>(null)
  const [proceso, setProceso] = useState<ProcesoAlmacenamientoIpc | null>(null)
  const [dialogo, setDialogo] = useState(false)

  const leer = useCallback(() => {
    window.shinobi.almacenamiento.estado().then(
      (e) => {
        setEstado(e)
        setProceso(e.proceso)
      },
      () => undefined
    )
  }, [])
  useEffect(() => {
    leer()
    return window.shinobi.almacenamiento.alCambiar((p) => {
      setProceso(p)
      if (p.estado !== 'en_curso') leer()
    })
  }, [leer])

  if (!estado) return null
  const enCurso = proceso?.estado === 'en_curso'
  const { convertibles: n, bytesConvertibles, bytesDespues } = estado
  const iniciar = () => {
    setDialogo(false)
    window.shinobi.almacenamiento.liberar().catch(() => undefined)
  }
  return (
    <div className={estilos.seccion} role="group" aria-labelledby={idTitulo}>
      <h2 id={idTitulo} className={estilos.subtitulo}>
        {AJALM.titulo}
      </h2>
      <p>
        {AJALM.uso(
          estado.canciones,
          formatearTamano(estado.bytes),
          estado.libreBytes === null ? null : formatearTamano(estado.libreBytes)
        )}
      </p>
      <div role="status">
        {proceso && (
          <p>
            {!enCurso
              ? textoFinal(proceso)
              : proceso.titulo
                ? AJALM.progreso(
                    proceso.titulo,
                    Math.min(proceso.hechas + 1, proceso.total),
                    proceso.total,
                    proceso.liberados > 0 ? formatearTamano(proceso.liberados) : '0 MB'
                  )
                : AJALM.espera}
          </p>
        )}
        {proceso && !enCurso && proceso.omitidas.length > 0 && (
          <p className={estilos.suave}>
            {AJALM.omitidas(proceso.omitidas.map((o) => o.titulo).join(', '))}
          </p>
        )}
      </div>
      {enCurso ? (
        <>
          <BarraProgreso
            etiqueta={AJALM.barra}
            valor={proceso.total ? Math.round((proceso.hechas / proceso.total) * 100) : 0}
            indeterminada={proceso.total === 0}
          />
          <p className={estilos.suave}>{AJALM.nota}</p>
          <div className={estilos.acciones}>
            <Boton
              variante="secundario"
              onClick={() => void window.shinobi.almacenamiento.detener().catch(() => undefined)}
            >
              {AJALM.detener}
            </Boton>
          </div>
        </>
      ) : n > 0 ? (
        <>
          <p className={estilos.suave}>
            {AJALM.ahorro(n, formatearTamano(bytesConvertibles - bytesDespues))}
          </p>
          <div className={estilos.acciones}>
            <Boton variante="secundario" onClick={() => setDialogo(true)}>
              {AJALM.boton}
            </Boton>
          </div>
        </>
      ) : (
        estado.canciones > 0 && <p className={estilos.suave}>{AJALM.nada}</p>
      )}
      <Dialogo
        abierto={dialogo}
        titulo={AJALM.dialogoTitulo(n)}
        onCancelar={() => setDialogo(false)}
        enfoqueInicial="[data-cancelar]"
        acciones={
          <>
            <Boton
              onClick={() => {
                setDialogo(false)
                abrirExportarPaquete({ tipo: 'biblioteca' })
              }}
            >
              {AJALM.dialogoCopia}
            </Boton>
            <Boton data-cancelar onClick={() => setDialogo(false)}>
              {AJALM.cancelar}
            </Boton>
            <Boton variante="primario" onClick={iniciar}>
              {AJALM.confirmar}
            </Boton>
          </>
        }
      >
        <p>
          {AJALM.dialogoCuentas(
            formatearTamano(bytesConvertibles),
            formatearTamano(bytesDespues),
            formatearTiempoEstimado((estado.duracionMs / 60_000) * SEGUNDOS_POR_MINUTO)
          )}
        </p>
        <p>{AJALM.dialogoIgual}</p>
        <p>{AJALM.dialogoAviso}</p>
      </Dialogo>
    </div>
  )
}
