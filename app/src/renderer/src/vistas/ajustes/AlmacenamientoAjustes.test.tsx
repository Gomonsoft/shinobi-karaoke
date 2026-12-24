import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EstadoAlmacenamientoIpc, ProcesoAlmacenamientoIpc } from '@shared/ipc'
import { AlmacenamientoAjustes } from './AlmacenamientoAjustes'

const base: EstadoAlmacenamientoIpc = {
  canciones: 21,
  bytes: 1_440_000_000,
  convertibles: 21,
  bytesConvertibles: 1_440_000_000,
  bytesDespues: 300_000_000,
  duracionMs: 21 * 240_000,
  libreBytes: 12_000_000_000,
  proceso: null
}

async function montar(estado: Partial<EstadoAlmacenamientoIpc> = {}) {
  let emitir: (p: ProcesoAlmacenamientoIpc) => void = () => undefined
  const api = {
    estado: vi.fn(() => Promise.resolve({ ...base, ...estado })),
    liberar: vi.fn(() => Promise.resolve()),
    detener: vi.fn(() => Promise.resolve()),
    alCambiar: vi.fn((cb: typeof emitir) => {
      emitir = cb
      return () => undefined
    })
  }
  vi.stubGlobal('shinobi', { almacenamiento: api })
  render(<AlmacenamientoAjustes />)
  await act(async () => undefined)
  return { api, emitir: (p: ProcesoAlmacenamientoIpc) => act(async () => emitir(p)) }
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Ajustes › Almacenamiento', () => {
  it('dice lo que ocupan, lo que se liberaría y pide confirmación con las cuentas', async () => {
    const { api } = await montar()
    expect(
      screen.getByText('Tus 21 canciones ocupan 1,4 GB. Quedan 12,0 GB libres en el disco.')
    ).toBeInTheDocument()
    expect(screen.getByText(/liberas unos 1,1 GB/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Liberar espacio…' }))
    expect(
      screen.getByRole('dialog', { name: '¿Comprimir el audio de 21 canciones?' })
    ).toBeInTheDocument()
    expect(
      screen.getByText('Pasarán de 1,4 GB a unos 300 MB. Tardará unos 4 minutos.')
    ).toBeVisible()
    expect(screen.getByRole('button', { name: 'Cancelar' })).toHaveFocus()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(api.liberar).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Liberar espacio…' }))
    fireEvent.click(screen.getByRole('button', { name: 'Liberar espacio' }))
    expect(api.liberar).toHaveBeenCalledTimes(1)
  })

  it('en curso muestra el avance y «Detener»; al terminar, lo liberado y lo que quedó sin comprimir', async () => {
    const { api, emitir } = await montar()
    const p: ProcesoAlmacenamientoIpc = {
      estado: 'en_curso',
      hechas: 2,
      total: 21,
      titulo: 'Luna de papel',
      liberados: 160_000_000,
      omitidas: []
    }
    await emitir(p)
    expect(
      screen.getByText('Comprimiendo «Luna de papel»… 3 de 21 · 160 MB liberados')
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Detener' }))
    expect(api.detener).toHaveBeenCalled()
    const terminado: ProcesoAlmacenamientoIpc = {
      ...p,
      estado: 'terminado',
      omitidas: [{ titulo: 'Río imaginario', motivo: 'en_uso' }]
    }
    api.estado.mockResolvedValue({ ...base, convertibles: 0, proceso: terminado })
    await emitir(terminado)
    expect(screen.getByText('Listo: has liberado 160 MB.')).toBeInTheDocument()
    expect(screen.getByText(/^Sin comprimir: Río imaginario\./)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Liberar espacio…' })).toBeNull()
  })

  it('sin nada que comprimir no hay botón', async () => {
    await montar({ convertibles: 0, bytesConvertibles: 0, bytesDespues: 0 })
    expect(screen.getByText('Todo el audio ya está comprimido.')).toBeInTheDocument()
    expect(screen.queryByRole('button')).toBeNull()
  })
})
