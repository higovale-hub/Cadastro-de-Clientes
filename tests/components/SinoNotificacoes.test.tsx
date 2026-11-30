import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import type { VencimentoDoDia } from '../../src/domain/notificacoes'
import type { StatusPermissaoNotificacao } from '../../src/services/notificacoes'

const mockNavigate = vi.fn()
const mockSolicitarPermissao = vi.fn()
const mockDefinirHabilitadas = vi.fn()
const mockVerificarENotificar = vi.fn()

let mockItens: VencimentoDoDia[] = []
let mockPermissao: StatusPermissaoNotificacao = 'default'
let mockHabilitadas = true

vi.mock('react-router-dom', async () => {
  const atual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return {
    ...atual,
    useNavigate: () => mockNavigate,
  }
})

vi.mock('../../src/aws/auth', () => ({
  useAuth: () => ({
    situacao: 'autorizado',
  }),
}))

vi.mock('dexie-react-hooks', () => ({
  useLiveQuery: () => mockItens,
}))

vi.mock('../../src/db/tenant', () => ({
  obterEmpresaAtivaId: () => 'emp-1',
}))

vi.mock('../../src/services/notificacoes', () => ({
  obterStatusPermissaoNotificacao: () => mockPermissao,
  notificacoesEstaoHabilitadas: () => mockHabilitadas,
  solicitarPermissaoNotificacao: () => mockSolicitarPermissao(),
  definirNotificacoesHabilitadas: (v: boolean) => mockDefinirHabilitadas(v),
  verificarENotificarVencimentosHoje: (...args: unknown[]) => mockVerificarENotificar(...args),
}))

import { SinoNotificacoes } from '../../src/components/SinoNotificacoes'

describe('SinoNotificacoes', () => {
  beforeEach(() => {
    mockNavigate.mockReset()
    mockSolicitarPermissao.mockReset().mockResolvedValue('granted')
    mockDefinirHabilitadas.mockReset()
    mockVerificarENotificar.mockReset().mockResolvedValue(true)
    mockItens = []
    mockPermissao = 'default'
    mockHabilitadas = true
  })

  it('exibe contador no sino, lista os vencimentos de hoje e navega ao clicar no cliente', async () => {
    const user = userEvent.setup()
    mockItens = [
      {
        parcelaId: 'p1',
        dividaId: 'd1',
        clienteId: 'cli-1',
        clienteNome: 'Maria Oliveira',
        descricaoDivida: 'Mensalidade',
        recorrente: true,
        numeroParcela: 3,
        valor: 150,
        vencimento: '2026-05-10',
      },
    ]

    render(
      <MemoryRouter>
        <SinoNotificacoes />
      </MemoryRouter>,
    )

    const gatilho = screen.getByRole('button', { name: /1 dívida vence hoje/i })
    expect(gatilho).toHaveTextContent('1')

    await user.click(gatilho)
    expect(screen.getByText(/Vencimentos de hoje/i)).toBeInTheDocument()
    expect(screen.getByText('Maria Oliveira')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Maria Oliveira/i }))
    expect(mockNavigate).toHaveBeenCalledWith('/clientes/cli-1')
  })

  it('permite ativar alertas no dispositivo quando permissão é default', async () => {
    const user = userEvent.setup()
    mockPermissao = 'default'
    mockItens = [
      {
        parcelaId: 'p1',
        dividaId: 'd1',
        clienteId: 'cli-1',
        clienteNome: 'João Silva',
        recorrente: false,
        numeroParcela: 1,
        valor: 80,
        vencimento: '2026-05-10',
      },
    ]

    render(
      <MemoryRouter>
        <SinoNotificacoes />
      </MemoryRouter>,
    )

    await user.click(screen.getByRole('button', { name: /Notificações de vencimento/i }))
    await user.click(screen.getByRole('button', { name: /Ativar alertas no dispositivo/i }))

    expect(mockSolicitarPermissao).toHaveBeenCalledTimes(1)
    expect(mockVerificarENotificar).toHaveBeenCalledTimes(1)
  })

  it('permite pausar e reativar alertas quando permissão já foi concedida', async () => {
    const user = userEvent.setup()
    mockPermissao = 'granted'
    mockHabilitadas = true

    render(
      <MemoryRouter>
        <SinoNotificacoes />
      </MemoryRouter>,
    )

    await user.click(screen.getByRole('button', { name: /Notificações de vencimento/i }))
    expect(screen.getByText('Nenhuma dívida vence hoje.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Pausar' }))
    expect(mockDefinirHabilitadas).toHaveBeenCalledWith(false)
    expect(screen.getByRole('button', { name: 'Reativar' })).toBeInTheDocument()
  })
})
