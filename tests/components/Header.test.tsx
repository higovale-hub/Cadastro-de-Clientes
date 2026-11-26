import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { Header } from '../../src/components/Header'
import type { SituacaoAuth } from '../../src/aws/auth'

const mockSair = vi.fn()
let mockSituacao: SituacaoAuth = 'offline'

vi.mock('../../src/aws/auth', () => ({
  useAuth: () => ({
    situacao: mockSituacao,
    sair: mockSair,
  }),
}))

vi.mock('../../src/components/SeloSaldo', () => ({
  SeloSaldo: () => <span data-testid="selo-saldo" />,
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
    mockSituacao = 'offline'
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
    const btnSair = screen.getByRole('button', { name: 'Sair' })
    await user.click(btnSair)
    expect(mockSair).toHaveBeenCalledTimes(1)
  })
})
