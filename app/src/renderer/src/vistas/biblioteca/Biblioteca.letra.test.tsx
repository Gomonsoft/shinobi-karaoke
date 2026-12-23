import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import type { CoincidenciaLetraIpc } from '@shared/ipc'
import { borradorRecienCreado } from '@shared/__fixtures__'
import { estadoP1, estadoSinCola } from '@shared/__fixtures__/sesion'
import { montarConSesion } from './montarConSesion'
import { resumenPrueba } from './resumenPrueba'
import { FILAS_LETRA } from './ResultadosLetra'

const luna = resumenPrueba({ id: 'l', titulo: 'Luna', artista: 'Ana', estado: 'lista' })
const rio = resumenPrueba({ id: 'r', titulo: 'Río', artista: 'Bea' })
const rota = resumenPrueba({ id: 'x', titulo: 'Rota', danada: true, motivo: 'pistas' })
const c = (id: string, verso = 'cruza la luna de papel'): CoincidenciaLetraIpc => ({
  id,
  verso,
  desde: 9,
  hasta: 13
})
const escribir = (value: string) =>
  fireEvent.change(screen.getByRole('searchbox'), { target: { value } })
const seccion = () => screen.findByRole('region', { name: /^En la letra/ })

describe('«En la letra» (propuesta 045)', () => {
  it('BUS-2: aparte de la rejilla, sin repetir ni incluir dañadas, y la fila abre la canción', async () => {
    const buscarEnLetra = vi.fn(async () => [c('l'), c('r'), c('x')])
    const { ir } = montarConSesion([luna, rio, rota], estadoSinCola(), {
      biblioteca: {
        buscarEnLetra,
        obtener: async () => ({ ...borradorRecienCreado(), resuelta: null }) as never
      }
    })
    await screen.findAllByRole('article')
    escribir('luna')
    const s = await seccion()
    expect(s).toHaveAccessibleName('En la letra · 1 canción')
    expect(screen.getAllByRole('article')).toHaveLength(1)
    expect(s.querySelector('mark')).toHaveTextContent('luna')
    fireEvent.click(
      within(s).getByRole('button', { name: 'Continuar «Río», Bea: «cruza la luna de papel»' })
    )
    await waitFor(() =>
      expect(ir).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'cancion', id: 'r' }))
    )
  })

  it('solo en la letra: lo dice, y reproduce o añade a la cola según la sesión', async () => {
    const biblioteca = { buscarEnLetra: async () => [c('l')] }
    const { abrir, unmount } = montarConSesion([luna, rio], estadoSinCola(), { biblioteca })
    await screen.findAllByRole('article')
    escribir('papel')
    fireEvent.click(await screen.findByRole('button', { name: /^Reproducir «Luna»/ }))
    expect(
      screen.getByText('Ningún título, artista o álbum coincide con «papel».')
    ).toBeInTheDocument()
    expect(abrir).toHaveBeenCalledWith('l')
    unmount()
    montarConSesion([luna, rio], estadoP1(), { biblioteca })
    await screen.findAllByRole('article')
    escribir('papel')
    expect(await screen.findByRole('button', { name: /^A la cola «Luna»/ })).toBeInTheDocument()
  })

  it('con menos de 3 letras no pregunta; respeta el filtro y no sale en modo selección', async () => {
    const buscarEnLetra = vi.fn(async () => [c('l'), c('r')])
    montarConSesion([luna, rio], estadoSinCola(), { biblioteca: { buscarEnLetra } })
    await screen.findAllByRole('article')
    escribir('pa')
    await act(() => new Promise((r) => setTimeout(r, 250)))
    expect(buscarEnLetra).not.toHaveBeenCalled()
    escribir('papel')
    expect(await seccion()).toHaveAccessibleName('En la letra · 2 canciones')
    fireEvent.click(screen.getByRole('radio', { name: 'Listas 1' }))
    expect(await seccion()).toHaveAccessibleName('En la letra · 1 canción')
    fireEvent.click(screen.getByRole('button', { name: 'Seleccionar' }))
    expect(screen.queryByRole('region', { name: /^En la letra/ })).toBeNull()
  })

  it('BUS-3: una respuesta atrasada de otro texto se descarta', async () => {
    const pedidas = new Map<string, (r: CoincidenciaLetraIpc[]) => void>()
    const buscarEnLetra = (t: string) =>
      new Promise<CoincidenciaLetraIpc[]>((r) => void pedidas.set(t, r))
    montarConSesion([luna, rio], estadoSinCola(), { biblioteca: { buscarEnLetra } })
    await screen.findAllByRole('article')
    escribir('papel')
    await waitFor(() => expect(pedidas.has('papel')).toBe(true))
    escribir('barco')
    await waitFor(() => expect(pedidas.has('barco')).toBe(true))
    await act(async () => pedidas.get('barco')!([c('r', 'el viejo barco')]))
    await act(async () => pedidas.get('papel')!([c('l')]))
    expect(await seccion()).toHaveTextContent('el viejo barco')
    expect(screen.queryByText(/papel/)).toBeNull()
  })

  it('muestra 30 filas y luego todas; el recuento va junto al campo y × lo vacía', async () => {
    const muchas = Array.from({ length: 40 }, (_, i) =>
      resumenPrueba({ id: `m${String(i)}`, titulo: `Tema ${String(i)}` })
    )
    montarConSesion(muchas, estadoSinCola(), {
      biblioteca: { buscarEnLetra: async () => muchas.map((m) => c(m.id)) }
    })
    await screen.findAllByRole('article')
    escribir('papel')
    const s = await seccion()
    expect(s.querySelectorAll('[data-letra]')).toHaveLength(FILAS_LETRA)
    expect(screen.getByText('0 de 40')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Mostrar las 40' }))
    expect(s.querySelectorAll('[data-letra]')).toHaveLength(40)
    fireEvent.click(screen.getByRole('button', { name: 'Vaciar el buscador' }))
    expect(screen.getByRole('searchbox')).toHaveValue('')
    expect(screen.getByRole('searchbox')).toHaveFocus()
  })
})
