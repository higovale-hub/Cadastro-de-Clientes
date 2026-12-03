import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { EditarDivida } from '../../src/pages/EditarDivida'

const { mockEditarDivida, mockNavigate, estadoMock } = vi.hoisted(() => ({
  mockEditarDivida: vi.fn(),
  mockNavigate: vi.fn(),
  estadoMock: {
    divida: {
      id: 'div-1',
      empresaId: 'emp-1',
      clienteId: 'cli-1',
      descricao: 'Compra na loja',
      valorTotal: 200,
      numeroParcelas: 2,
      diaVencimento: 10,
      primeiraData: '2026-05-10',
      recorrente: false,
      status: 'ativa' as const,
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-01T00:00:00Z',
      syncStatus: 'sincronizado' as const,
    },
    parcelas: [
      {
        id: 'p-1',
        empresaId: 'emp-1',
        dividaId: 'div-1',
        clienteId: 'cli-1',
        numero: 1,
        valor: 100,
        vencimento: '2026-05-10',
        status: 'paga' as const,
        pagoEm: '2026-05-10T10:00:00Z',
        atualizadoEm: '2026-05-10T10:00:00Z',
        syncStatus: 'sincronizado' as const,
      },
      {
        id: 'p-2',
        empresaId: 'emp-1',
        dividaId: 'div-1',
        clienteId: 'cli-1',
        numero: 2,
        valor: 100,
        vencimento: '2026-06-10',
        status: 'aberta' as const,
        atualizadoEm: '2026-01-01T00:00:00Z',
        syncStatus: 'sincronizado' as const,
      },
    ],
    empresa: {
      id: 'emp-1',
      nome: 'Loja Exemplo',
      plano: 'essencial' as const,
      statusAssinatura: 'ativa' as const,
      saldoCreditos: 5,
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-01T00:00:00Z',
      syncStatus: 'sincronizado' as const,
    },
  },
}))

vi.mock('dexie-react-hooks', () => ({
  useLiveQuery: vi.fn((fn: () => unknown) => fn()),
}))

vi.mock('react-router-dom', async () => {
  const atual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return {
    ...atual,
    useNavigate: () => mockNavigate,
  }
})

vi.mock('../../src/db/db', () => ({
  db: {
    dividas: {
      get: () => estadoMock.divida,
    },
    empresas: {
      get: () => estadoMock.empresa,
    },
    syncMeta: {
      get: async () => undefined,
    },
  },
}))

vi.mock('../../src/aws/sync', () => ({
  obterStatus: async () => ({
    estado: 'ocioso',
    pendencias: 0,
    ultimoErro: null,
    ultimaSync: null,
  }),
  assinarSync: () => () => {},
  sincronizarAgora: vi.fn(),
}))

vi.mock('../../src/db/repo', () => ({
  editarDivida: (...args: unknown[]) => mockEditarDivida(...args),
  listarParcelasDaDivida: () => estadoMock.parcelas,
  obterEmpresaAtiva: () => estadoMock.empresa,
  listarVencimentosHoje: () => [],
}))

vi.mock('../../src/aws/auth', () => ({
  useAuth: () => ({
    situacao: 'autorizado',
    ehSuperAdmin: false,
    empresaSimulada: null,
    sair: vi.fn(),
  }),
}))

function renderizar() {
  return render(
    <MemoryRouter initialEntries={['/clientes/cli-1/dividas/div-1/editar']}>
      <Routes>
        <Route path="/clientes/:clienteId/dividas/:dividaId/editar" element={<EditarDivida />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('EditarDivida — cobrança de 1 token por alteração', () => {
  beforeEach(() => {
    mockEditarDivida.mockReset().mockResolvedValue(undefined)
    mockNavigate.mockReset()
    estadoMock.empresa = {
      ...estadoMock.empresa,
      statusAssinatura: 'ativa',
      saldoCreditos: 5,
    }
  })

  it('exibe aviso informativo de 1 token e não abre modal nem cobra quando nada foi alterado (no-op)', async () => {
    const user = userEvent.setup()
    renderizar()

    expect(screen.getByText(/Alterar esta dívida consome/i)).toBeInTheDocument()
    expect(screen.getByText(/Saldo atual:/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Salvar alterações/i }))

    expect(screen.getByText('Nenhuma alteração detectada.')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(mockEditarDivida).not.toHaveBeenCalled()
  })

  it('bloqueia envio quando saldo é 0 sem abrir modal e oferece atalho para /empresa/creditos', async () => {
    const user = userEvent.setup()
    estadoMock.empresa = { ...estadoMock.empresa, saldoCreditos: 0 }
    renderizar()

    expect(screen.getByText(/Saldo insuficiente para editar dívida/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Ver extrato e créditos/i }))
    expect(mockNavigate).toHaveBeenCalledWith('/empresa/creditos')

    const inputDesc = screen.getByDisplayValue('Compra na loja')
    await user.clear(inputDesc)
    await user.type(inputDesc, 'Compra alterada')
    await user.click(screen.getByRole('button', { name: /Salvar alterações/i }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(mockEditarDivida).not.toHaveBeenCalled()
    expect(screen.getByText(/Solicite uma recarga para continuar/i)).toBeInTheDocument()
  })

  it('abre modal de confirmação com saldo atual → saldo após alteração e só persiste após confirmar', async () => {
    const user = userEvent.setup()
    renderizar()

    const inputDesc = screen.getByDisplayValue('Compra na loja')
    await user.clear(inputDesc)
    await user.type(inputDesc, 'Compra revisada')
    await user.click(screen.getByRole('button', { name: /Salvar alterações/i }))

    const dialog = screen.getByRole('dialog')
    expect(dialog).toBeInTheDocument()
    expect(screen.getByText('Confirmar alteração da dívida')).toBeInTheDocument()
    expect(screen.getByText(/Saldo atual: 5 → Saldo após alteração: 4/i)).toBeInTheDocument()
    expect(mockEditarDivida).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: /Confirmar e usar 1 token/i }))

    await waitFor(() => {
      expect(mockEditarDivida).toHaveBeenCalledTimes(1)
    })
    expect(mockEditarDivida).toHaveBeenCalledWith(
      'div-1',
      expect.objectContaining({ descricao: 'Compra revisada' }),
    )
    expect(mockNavigate).toHaveBeenCalledWith('/clientes/cli-1', {
      replace: true,
      state: { toast: 'Dívida atualizada. 1 token utilizado.' },
    })
  })
})
