import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { Inicio } from '../../src/pages/Inicio'

const mockNavigate = vi.fn()
let mockEhAdminEmpresa = false

vi.mock('react-router-dom', async () => {
  const atual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return {
    ...atual,
    useNavigate: () => mockNavigate,
  }
})

vi.mock('../../src/aws/auth', () => ({
  useAuth: () => ({
    situacao: 'offline',
    ehAdminEmpresa: mockEhAdminEmpresa,
    ehSuperAdmin: false,
    empresaSimulada: null,
    sair: vi.fn(),
    voltarParaBackoffice: vi.fn(),
  }),
}))

describe('Inicio', () => {
  beforeEach(() => {
    mockNavigate.mockReset()
    mockEhAdminEmpresa = false
  })

  it('exibe as 4 opções padrão para operador (incluindo Cadastro em lote, sem gestão de usuários)', () => {
    render(
      <MemoryRouter>
        <Inicio />
      </MemoryRouter>,
    )

    expect(screen.getByText('Cadastrar novo cliente')).toBeInTheDocument()
    expect(screen.getByText('Cadastro em lote')).toBeInTheDocument()
    expect(screen.getByText('Buscar cliente')).toBeInTheDocument()
    expect(screen.getByText('Ver lista de clientes')).toBeInTheDocument()
    expect(screen.queryByText('Usuários da empresa')).not.toBeInTheDocument()
  })

  it('exibe a opção "Usuários da empresa" quando ehAdminEmpresa é true', () => {
    mockEhAdminEmpresa = true
    render(
      <MemoryRouter>
        <Inicio />
      </MemoryRouter>,
    )

    expect(screen.getByText('Usuários da empresa')).toBeInTheDocument()
  })

  it('navega para a rota correspondente ao clicar ou pressionar Enter no card', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <Inicio />
      </MemoryRouter>,
    )

    await user.click(screen.getByRole('button', { name: /Cadastrar novo cliente/i }))
    expect(mockNavigate).toHaveBeenCalledWith('/clientes/novo')

    await user.click(screen.getByRole('button', { name: /Cadastro em lote/i }))
    expect(mockNavigate).toHaveBeenCalledWith('/clientes/lote')

    const cardBuscar = screen.getByRole('button', { name: /Buscar cliente/i })
    cardBuscar.focus()
    await user.keyboard('{Enter}')
    expect(mockNavigate).toHaveBeenCalledWith('/buscar')
  })
})
