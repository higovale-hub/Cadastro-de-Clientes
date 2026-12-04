import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { Inicio } from '../../src/pages/Inicio'
import type { VencimentoDoDia } from '../../src/domain/notificacoes'

const mockNavigate = vi.fn()
let mockEhAdminEmpresa = false
let mockVencimentosHoje: VencimentoDoDia[] = []

vi.mock('dexie-react-hooks', () => ({
  useLiveQuery: () => mockVencimentosHoje,
}))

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
    mockVencimentosHoje = []
  })

  it('exibe as 5 opções padrão para operador (incluindo Cadastro em lote e Relatórios, sem gestão de usuários)', () => {
    render(
      <MemoryRouter>
        <Inicio />
      </MemoryRouter>,
    )

    expect(screen.getByText('Cadastrar novo cliente')).toBeInTheDocument()
    expect(screen.getByText('Cadastro em lote')).toBeInTheDocument()
    expect(screen.getByText('Buscar cliente')).toBeInTheDocument()
    expect(screen.getByText('Ver lista de clientes')).toBeInTheDocument()
    expect(screen.getByText('Inadimplência, previsão, caixa e extratos')).toBeInTheDocument()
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

  it('exibe banner de aviso quando há dívidas vencendo hoje e navega para o cliente ao clicar', async () => {
    const user = userEvent.setup()
    mockVencimentosHoje = [
      {
        parcelaId: 'p1',
        dividaId: 'd1',
        clienteId: 'cli-42',
        clienteNome: 'Pedro Santos',
        recorrente: false,
        numeroParcela: 2,
        valor: 250,
        vencimento: '2026-05-10',
      },
    ]

    render(
      <MemoryRouter>
        <Inicio />
      </MemoryRouter>,
    )

    expect(screen.getByText(/1 dívida vence hoje/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Pedro Santos/i }))
    expect(mockNavigate).toHaveBeenCalledWith('/clientes/cli-42')
  })
})
