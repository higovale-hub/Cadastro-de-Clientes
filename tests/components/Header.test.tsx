import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { Header } from '../../src/components/Header'
import type { EmpresaSimulada, SituacaoAuth } from '../../src/aws/auth'

const mockSair = vi.fn()
const mockVoltarParaBackoffice = vi.fn()
let mockSituacao: SituacaoAuth = 'offline'
let mockEhSuperAdmin = false
let mockEmpresaSimulada: EmpresaSimulada | null = null

vi.mock('../../src/aws/auth', () => ({
  useAuth: () => ({
    situacao: mockSituacao,
    sair: mockSair,
    ehSuperAdmin: mockEhSuperAdmin,
    empresaSimulada: mockEmpresaSimulada,
    voltarParaBackoffice: mockVoltarParaBackoffice,
  }),
}))

vi.mock('../../src/components/SeloSaldo', () => ({
  SeloSaldo: () => <span data-testid="selo-saldo" />,
}))

vi.mock('../../src/components/SinoNotificacoes', () => ({
  SinoNotificacoes: () => <span data-testid="sino-notificacoes" />,
}))

vi.mock('../../src/components/BannerAssinatura', () => ({
  BannerAssinatura: () => null,
}))

vi.mock('../../src/components/StatusSync', () => ({
  StatusSync: () => <span data-testid="status-sync">Sincronizado</span>,
}))

vi.mock('../../src/components/StatusConexao', () => ({
  StatusConexao: () => <span data-testid="status-conexao">Online</span>,
}))

describe('Header', () => {
  beforeEach(() => {
    mockSair.mockReset()
    mockVoltarParaBackoffice.mockReset().mockResolvedValue(undefined)
    mockSituacao = 'offline'
    mockEhSuperAdmin = false
    mockEmpresaSimulada = null
  })

  it('renderiza título e exibe o botão Voltar apenas quando mostrarVoltar é true', () => {
    const { rerender } = render(
      <MemoryRouter>
        <Header titulo="Controle de Clientes" />
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { name: 'Controle de Clientes' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Voltar' })).not.toBeInTheDocument()

    rerender(
      <MemoryRouter>
        <Header titulo="Detalhes do cliente" mostrarVoltar />
      </MemoryRouter>,
    )

    expect(screen.getByRole('button', { name: 'Voltar' })).toBeInTheDocument()
  })

  it('em modo offline exibe StatusConexao e não exibe botão Sair', () => {
    mockSituacao = 'offline'
    render(
      <MemoryRouter>
        <Header titulo="Início" />
      </MemoryRouter>,
    )

    expect(screen.getByTestId('status-conexao')).toBeInTheDocument()
    expect(screen.queryByTestId('status-sync')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sair' })).not.toBeInTheDocument()
  })

  it('quando autorizado exibe StatusSync e dispara sair() ao clicar em Sair', async () => {
    const user = userEvent.setup()
    mockSituacao = 'autorizado'

    render(
      <MemoryRouter>
        <Header titulo="Início" />
      </MemoryRouter>,
    )

    expect(screen.getByTestId('status-sync')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Voltar ao Backoffice/i })).not.toBeInTheDocument()

    const btnSair = screen.getByRole('button', { name: 'Sair' })
    await user.click(btnSair)
    expect(mockSair).toHaveBeenCalledTimes(1)
  })

  it('exibe a faixa de retorno ao Backoffice somente para o super-admin dentro de uma empresa', async () => {
    const user = userEvent.setup()
    mockSituacao = 'autorizado'
    mockEhSuperAdmin = true
    mockEmpresaSimulada = { id: 'emp-1', nome: 'Loja do João' }

    render(
      <MemoryRouter>
        <Header titulo="Controle de Clientes" />
      </MemoryRouter>,
    )

    expect(screen.getByText(/Loja do João/)).toBeInTheDocument()
    const btnVoltarBackoffice = screen.getByRole('button', { name: /Voltar ao Backoffice/i })
    await user.click(btnVoltarBackoffice)
    expect(mockVoltarParaBackoffice).toHaveBeenCalledTimes(1)
  })

  it('não exibe a faixa de Backoffice para usuários comuns mesmo se empresaSimulada existir', () => {
    mockSituacao = 'autorizado'
    mockEhSuperAdmin = false
    mockEmpresaSimulada = { id: 'emp-1', nome: 'Loja do João' }

    render(
      <MemoryRouter>
        <Header titulo="Controle de Clientes" />
      </MemoryRouter>,
    )

    expect(screen.queryByRole('button', { name: /Voltar ao Backoffice/i })).not.toBeInTheDocument()
  })

  it('exibe atalho de Relatórios para usuários da empresa e oculta quando já está em /relatorios ou no Backoffice', () => {
    mockSituacao = 'autorizado'
    const first = render(
      <MemoryRouter initialEntries={['/']}>
        <Header titulo="Controle de Clientes" />
      </MemoryRouter>,
    )
    expect(screen.getByRole('button', { name: 'Relatórios' })).toBeInTheDocument()
    first.unmount()

    const second = render(
      <MemoryRouter initialEntries={['/relatorios']}>
        <Header titulo="Relatórios" mostrarVoltar />
      </MemoryRouter>,
    )
    expect(screen.queryByRole('button', { name: 'Relatórios' })).not.toBeInTheDocument()
    second.unmount()

    mockSituacao = 'super_admin'
    render(
      <MemoryRouter initialEntries={['/backoffice']}>
        <Header titulo="Backoffice" />
      </MemoryRouter>,
    )
    expect(screen.queryByRole('button', { name: 'Relatórios' })).not.toBeInTheDocument()
  })
})
