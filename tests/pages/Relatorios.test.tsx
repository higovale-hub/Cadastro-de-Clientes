import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { Relatorios } from '../../src/pages/Relatorios'
import type { BaseDadosRelatorios } from '../../src/domain/relatorios'
import type { Empresa } from '../../src/db/types'

const { mockExportarRelatorio, mockBaseRef, mockEmpresaRef } = vi.hoisted(() => ({
  mockExportarRelatorio: vi.fn(),
  mockBaseRef: { current: null as BaseDadosRelatorios | null },
  mockEmpresaRef: { current: undefined as Empresa | undefined },
}))

vi.mock('dexie-react-hooks', () => ({
  useLiveQuery: (fn: () => unknown) => {
    const src = fn.toString()
    if (src.includes('obterEmpresaAtiva')) return mockEmpresaRef.current
    if (src.includes('carregarBaseRelatorios')) return mockBaseRef.current
    return []
  },
}))

vi.mock('../../src/aws/auth', () => ({
  useAuth: () => ({
    situacao: 'offline',
    ehAdminEmpresa: true,
    ehSuperAdmin: false,
    empresaSimulada: null,
    sair: vi.fn(),
    voltarParaBackoffice: vi.fn(),
  }),
}))

vi.mock('../../src/domain/exportacaoRelatorios', () => ({
  exportarRelatorio: mockExportarRelatorio,
}))

vi.mock('../../src/domain/dates', async () => {
  const atual = await vi.importActual<typeof import('../../src/domain/dates')>(
    '../../src/domain/dates',
  )
  return {
    ...atual,
    todayISO: () => '2026-05-20',
  }
})

function criarBaseExemplo(): BaseDadosRelatorios {
  return {
    clientes: [
      {
        id: 'cli-1',
        empresaId: 'emp-1',
        nomeCompleto: 'Maria Oliveira',
        nomeBusca: 'maria oliveira',
        telefone: '11988887777',
        criadoEm: '2026-01-01T10:00:00.000Z',
        atualizadoEm: '2026-01-01T10:00:00.000Z',
        syncStatus: 'local',
      },
      {
        id: 'cli-2',
        empresaId: 'emp-1',
        nomeCompleto: 'Pedro Henrique',
        nomeBusca: 'pedro henrique',
        telefone: '11977776666',
        criadoEm: '2026-01-05T10:00:00.000Z',
        atualizadoEm: '2026-01-05T10:00:00.000Z',
        syncStatus: 'local',
      },
    ],
    dividas: [
      {
        id: 'div-1',
        empresaId: 'emp-1',
        clienteId: 'cli-1',
        descricao: 'Compra Loja',
        valorTotal: 400,
        numeroParcelas: 2,
        diaVencimento: 10,
        primeiraData: '2026-05-10',
        status: 'ativa',
        criadoEm: '2026-04-01T10:00:00.000Z',
        atualizadoEm: '2026-04-01T10:00:00.000Z',
        syncStatus: 'local',
      },
      {
        id: 'div-2',
        empresaId: 'emp-1',
        clienteId: 'cli-2',
        descricao: 'Plano Mensal',
        valorTotal: 150,
        numeroParcelas: 2,
        diaVencimento: 25,
        primeiraData: '2026-04-25',
        recorrente: true,
        status: 'ativa',
        criadoEm: '2026-04-01T10:00:00.000Z',
        atualizadoEm: '2026-04-01T10:00:00.000Z',
        syncStatus: 'local',
      },
    ],
    parcelas: [
      // Vencida (10 dias) + lembrete enviado
      {
        id: 'parc-1',
        empresaId: 'emp-1',
        dividaId: 'div-1',
        clienteId: 'cli-1',
        numero: 1,
        valor: 200,
        vencimento: '2026-05-10',
        status: 'aberta',
        ultimoLembreteEm: '2026-05-12T15:00:00.000Z',
        atualizadoEm: '2026-05-12T15:00:00.000Z',
        syncStatus: 'local',
      },
      // Futura parcelada
      {
        id: 'parc-2',
        empresaId: 'emp-1',
        dividaId: 'div-1',
        clienteId: 'cli-1',
        numero: 2,
        valor: 200,
        vencimento: '2026-06-10',
        status: 'aberta',
        atualizadoEm: '2026-04-01T10:00:00.000Z',
        syncStatus: 'local',
      },
      // Paga no prazo após lembrete
      {
        id: 'parc-3',
        empresaId: 'emp-1',
        dividaId: 'div-2',
        clienteId: 'cli-2',
        numero: 1,
        valor: 150,
        vencimento: '2026-05-05',
        status: 'paga',
        pagoEm: '2026-05-04T12:00:00.000Z',
        ultimoLembreteEm: '2026-05-03T12:00:00.000Z',
        atualizadoEm: '2026-05-04T12:00:00.000Z',
        syncStatus: 'local',
      },
      // Futura recorrente
      {
        id: 'parc-4',
        empresaId: 'emp-1',
        dividaId: 'div-2',
        clienteId: 'cli-2',
        numero: 2,
        valor: 150,
        vencimento: '2026-05-25',
        status: 'aberta',
        atualizadoEm: '2026-05-04T12:00:00.000Z',
        syncStatus: 'local',
      },
    ],
    pagamentos: [
      {
        id: 'pag-1',
        empresaId: 'emp-1',
        parcelaId: 'parc-3',
        dividaId: 'div-2',
        clienteId: 'cli-2',
        valorPago: 150,
        dataPagamento: '2026-05-04T12:00:00.000Z',
        syncStatus: 'local',
      },
    ],
  }
}

describe('Relatorios (Central de Relatórios)', () => {
  beforeEach(() => {
    mockExportarRelatorio.mockReset().mockResolvedValue('relatorio.xlsx')
    mockBaseRef.current = criarBaseExemplo()
    // Mesmo com assinatura suspensa (modo somente leitura), relatórios ficam liberados.
    mockEmpresaRef.current = {
      id: 'emp-1',
      nome: 'Loja Exemplo',
      plano: 'gratis',
      statusAssinatura: 'suspensa',
      saldoCreditos: 0,
      criadoEm: '2026-01-01T00:00:00.000Z',
      atualizadoEm: '2026-01-01T00:00:00.000Z',
      syncStatus: 'local',
    }
  })

  it('renderiza todas as 6 abas mesmo no plano Grátis com assinatura suspensa e permite exportar XLSX/CSV', async () => {
    const user = userEvent.setup()

    render(
      <MemoryRouter initialEntries={['/relatorios']}>
        <Relatorios />
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { name: 'Relatórios' })).toBeInTheDocument()
    expect(screen.getByRole('tab', { name: /Inadimplência/i })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getByText('Maria Oliveira')).toBeInTheDocument()
    expect(screen.getByText(/Lembrete enviado em/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Exportar XLSX/i }))
    expect(mockExportarRelatorio).toHaveBeenCalledWith('xlsx', expect.any(Object))

    await user.click(screen.getByRole('tab', { name: /Previsão/i }))
    expect(screen.getByText(/Previsão de Recebimentos/i)).toBeInTheDocument()
    expect(screen.getByText('Plano Mensal · #2')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /Caixa/i }))
    expect(screen.getByText(/Recebimentos Realizados/i)).toBeInTheDocument()
    expect(screen.getAllByText('No prazo').length).toBeGreaterThanOrEqual(2)

    await user.click(screen.getByRole('tab', { name: /Recorrência/i }))
    expect(screen.getByText(/Receita Recorrente/i)).toBeInTheDocument()
    expect(screen.getByText('Em dia')).toBeInTheDocument()

    await user.click(screen.getByRole('tab', { name: /Ranking/i }))
    expect(screen.getByText(/Ranking de Clientes/i)).toBeInTheDocument()
    expect(screen.getAllByText('Bom Pagador').length).toBeGreaterThanOrEqual(1)
    expect(screen.queryByRole('tab', { name: /WhatsApp/i })).not.toBeInTheDocument()
  })

  it('abre diretamente o Extrato Individual do Cliente via query string e aciona window.print()', async () => {
    const user = userEvent.setup()
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {})

    render(
      <MemoryRouter initialEntries={['/relatorios?aba=extrato&clienteId=cli-2']}>
        <Relatorios />
      </MemoryRouter>,
    )

    expect(screen.getByRole('tab', { name: /Extrato do Cliente/i })).toHaveAttribute(
      'aria-selected',
      'true',
    )
    expect(screen.getAllByText('Pedro Henrique').length).toBeGreaterThanOrEqual(2)
    expect(screen.getByText('Plano Mensal')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Imprimir \/ PDF/i }))
    expect(printSpy).toHaveBeenCalledTimes(1)
    printSpy.mockRestore()
  })

  it('exibe estado vazio amigável quando não há dados cadastrados', () => {
    mockBaseRef.current = { clientes: [], dividas: [], parcelas: [], pagamentos: [] }

    render(
      <MemoryRouter initialEntries={['/relatorios']}>
        <Relatorios />
      </MemoryRouter>,
    )

    expect(screen.getByText(/Nenhuma parcela vencida nesta visão/i)).toBeInTheDocument()
  })

  it('filtra faixas de aging, alterna ordenação do ranking e exporta CSV', async () => {
    const user = userEvent.setup()

    render(
      <MemoryRouter initialEntries={['/relatorios']}>
        <Relatorios />
      </MemoryRouter>,
    )

    // Filtra para faixa +60 dias (sem itens -> estado vazio específico)
    await user.click(screen.getByRole('button', { name: /\+60 dias/i }))
    expect(
      screen.getByText(/Não há parcelas vencidas na faixa de atraso selecionada/i),
    ).toBeInTheDocument()

    // Volta para todas as faixas e exporta CSV
    await user.click(screen.getByRole('button', { name: /Mostrar todas as faixas/i }))
    await user.click(screen.getByRole('button', { name: /Exportar CSV/i }))
    expect(mockExportarRelatorio).toHaveBeenCalledWith('csv', expect.any(Object))

    // Testa filtro e ordenação dinâmica na aba Ranking
    await user.click(screen.getByRole('tab', { name: /Ranking/i }))
    await user.selectOptions(screen.getByLabelText(/Ordenar por/i), 'valor_vencido')
    await user.click(screen.getByRole('button', { name: 'Bom Pagador' }))
    expect(screen.getByText('Pedro Henrique')).toBeInTheDocument()
    expect(screen.queryByText('Maria Oliveira')).not.toBeInTheDocument()
  })
})
