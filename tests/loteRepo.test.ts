import { describe, it, expect, vi, beforeEach } from 'vitest'
import { gerarCabecalhoModelo, ErroImportacaoLote } from '../src/domain/lote'

const {
  mockCriarCliente,
  mockCriarDivida,
  mockNuvemAtiva,
  mockSincronizar,
  mockObterStatus,
} = vi.hoisted(() => ({
  mockCriarCliente: vi.fn(),
  mockCriarDivida: vi.fn(),
  mockNuvemAtiva: vi.fn(() => false),
  mockSincronizar: vi.fn().mockResolvedValue(undefined),
  mockObterStatus: vi.fn().mockResolvedValue({
    estado: 'ocioso',
    pendencias: 0,
    ultimoErro: null,
    ultimaSync: null,
  }),
}))

vi.mock('../src/db/repo', async () => {
  const atual = await vi.importActual<typeof import('../src/db/repo')>('../src/db/repo')
  return {
    ...atual,
    criarCliente: (...args: unknown[]) => mockCriarCliente(...args),
    criarDivida: (...args: unknown[]) => mockCriarDivida(...args),
  }
})

vi.mock('../src/aws/adapters', () => ({
  nuvemAtiva: () => mockNuvemAtiva(),
}))

vi.mock('../src/aws/sync', () => ({
  sincronizar: (...args: unknown[]) => mockSincronizar(...args),
  obterStatus: (...args: unknown[]) => mockObterStatus(...args),
}))

import { executarImportacaoLote } from '../src/db/loteRepo'
import { SaldoInsuficienteError } from '../src/db/repo'

describe('loteRepo — execução da importação em lote', () => {
  beforeEach(() => {
    mockCriarCliente.mockReset()
    mockCriarDivida.mockReset().mockResolvedValue({ id: 'div-1' })
    mockNuvemAtiva.mockReset().mockReturnValue(false)
    mockSincronizar.mockReset().mockResolvedValue(undefined)
    mockObterStatus.mockReset().mockResolvedValue({
      estado: 'ocioso',
      pendencias: 0,
      ultimoErro: null,
      ultimaSync: null,
    })
  })

  it('cadastra clientes válidos com múltiplas dívidas e reporta saldo insuficiente e erros de conteúdo', async () => {
    mockCriarCliente
      .mockResolvedValueOnce({ id: 'cli-1', nomeCompleto: 'Maria Silva' })
      .mockRejectedValueOnce(new SaldoInsuficienteError())

    const cab = gerarCabecalhoModelo(2)
    const matriz: unknown[][] = [
      cab,
      // Linha 2: válida com 2 dívidas
      [
        'Maria Silva',
        '11988887777',
        '',
        '',
        '',
        'D1',
        '100,00',
        '2',
        '10',
        '10/12/2026',
        'D2',
        '200,00',
        '4',
        '15',
        '15/12/2026',
      ],
      // Linha 3: erro de conteúdo (sem telefone)
      ['Sem Telefone', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
      // Linha 4: válida, mas falha por saldo insuficiente
      ['João Sem Saldo', '11977776666', '', '', '', '', '', '', '', '', '', '', '', '', ''],
    ]

    const rel = await executarImportacaoLote(matriz)

    expect(rel.totalLinhas).toBe(3)
    expect(rel.totalSucessos).toBe(1)
    expect(rel.totalDividasCriadas).toBe(2)
    expect(rel.totalErros).toBe(2)
    expect(rel.sucessos[0]).toEqual({
      linha: 2,
      clienteId: 'cli-1',
      nomeCompleto: 'Maria Silva',
      qtdDividas: 2,
    })
    expect(rel.erros.map((e) => [e.linha, e.categoria])).toEqual([
      [3, 'formato_conteudo'],
      [4, 'saldo_insuficiente'],
    ])
    expect(mockCriarDivida).toHaveBeenCalledTimes(2)
  })

  it('reporta erro de conexão quando nuvem está ativa e o navegador está offline', async () => {
    mockNuvemAtiva.mockReturnValue(true)
    const descOriginal = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: false },
      configurable: true,
    })

    try {
      const cab = gerarCabecalhoModelo(1)
      await expect(
        executarImportacaoLote([cab, ['Ana', '11999990000', '', '', '', '', '', '', '', '']]),
      ).rejects.toSatisfy(
        (e: unknown) => e instanceof ErroImportacaoLote && e.categoria === 'conexao',
      )
    } finally {
      if (descOriginal) Object.defineProperty(globalThis, 'navigator', descOriginal)
    }
  })

  it('sinaliza erroConexao no relatório se a sincronização pós-lote falhar', async () => {
    mockNuvemAtiva.mockReturnValue(true)
    mockCriarCliente.mockResolvedValueOnce({ id: 'cli-1', nomeCompleto: 'Ana' })
    mockObterStatus.mockResolvedValueOnce({
      estado: 'ocioso',
      pendencias: 1,
      ultimoErro: 'Network unreachable',
      ultimaSync: null,
    })

    const cab = gerarCabecalhoModelo(1)
    const rel = await executarImportacaoLote([
      cab,
      ['Ana', '11999990000', '', '', '', '', '', '', '', ''],
    ])

    expect(rel.totalSucessos).toBe(1)
    expect(rel.erroConexao).toMatch(/erro de conexão/i)
    expect(rel.erroConexao).toMatch(/Network unreachable/)
  })
})
