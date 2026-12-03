import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { SeloSaldo } from '../../src/components/SeloSaldo'
import { PRECO_REFERENCIA_POR_CREDITO } from '../../src/aws/empresas'
import { formatBRL } from '../../src/domain/money'
import type { SituacaoAuth } from '../../src/aws/auth'

let mockSituacao: SituacaoAuth = 'autorizado'
let mockEmpresa: { nome: string; saldoCreditos: number } | undefined = undefined

vi.mock('../../src/aws/auth', () => ({
  useAuth: () => ({ situacao: mockSituacao }),
}))

vi.mock('dexie-react-hooks', () => ({
  useLiveQuery: () => mockEmpresa,
}))

describe('SeloSaldo', () => {
  beforeEach(() => {
    mockSituacao = 'autorizado'
    mockEmpresa = { nome: 'Loja do João', saldoCreditos: 20 }
  })

  it('não renderiza quando a situação não é autorizado', () => {
    mockSituacao = 'offline'
    const { container } = render(<SeloSaldo />)
    expect(container).toBeEmptyDOMElement()
  })

  it('exibe saldo normal e mostra detalhes com valor em R$ ao abrir popover', async () => {
    const user = userEvent.setup()
    mockEmpresa = { nome: 'Loja do João', saldoCreditos: 20 }

    render(<SeloSaldo />)

    const gatilho = screen.getByRole('button', { name: /Saldo de créditos: 20/i })
    expect(gatilho).not.toHaveClass('selo-saldo-baixo')

    await user.click(gatilho)
    expect(screen.getByText('Loja do João')).toBeInTheDocument()
    const valorEsperado = formatBRL(20 * PRECO_REFERENCIA_POR_CREDITO).replace(/\u00a0/g, ' ')
    expect(
      screen.getByText((conteudo) => conteudo.replace(/\u00a0/g, ' ') === valorEsperado),
    ).toBeInTheDocument()
    expect(screen.queryByText(/Saldo baixo/i)).not.toBeInTheDocument()
  })

  it('destaca com classe selo-saldo-baixo e alerta quando saldo <= 5', async () => {
    const user = userEvent.setup()
    mockEmpresa = { nome: 'Loja do João', saldoCreditos: 3 }

    render(<SeloSaldo />)

    const gatilho = screen.getByRole('button', { name: /Saldo de créditos: 3/i })
    expect(gatilho).toHaveClass('selo-saldo-baixo')

    await user.click(gatilho)
    expect(screen.getByText(/Saldo baixo/i)).toBeInTheDocument()
  })

  it('exibe plano atual e botão para abrir o extrato de créditos quando dentro de um Router', async () => {
    const user = userEvent.setup()
    mockEmpresa = { nome: 'Loja do João', saldoCreditos: 12 }

    render(
      <MemoryRouter>
        <SeloSaldo />
      </MemoryRouter>,
    )

    await user.click(screen.getByRole('button', { name: /Saldo de créditos: 12/i }))
    expect(screen.getByText('Essencial')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Ver extrato de créditos/i })).toBeInTheDocument()
  })
})
