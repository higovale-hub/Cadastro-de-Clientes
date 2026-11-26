import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { CloudAdapter } from '../../src/aws/adapters/types'

const { tabelas } = vi.hoisted(() => {
  // Fake leve em memória compatível com os métodos do Dexie usados por sync.ts.
  class FakeTabela<T extends { id?: string; chave?: string }> {
    dados = new Map<string, T>()
    private campoChave: 'id' | 'chave'

    constructor(campoChave: 'id' | 'chave' = 'id') {
      this.campoChave = campoChave
    }

    private chaveDe(item: T): string {
      return String(item[this.campoChave])
    }

    async get(chave: string): Promise<T | undefined> {
      const item = this.dados.get(chave)
      return item ? { ...item } : undefined
    }

    async put(item: T): Promise<void> {
      this.dados.set(this.chaveDe(item), { ...item })
    }

    async update(chave: string, patch: Partial<T>): Promise<void> {
      const atual = this.dados.get(chave)
      if (!atual) return
      this.dados.set(chave, { ...atual, ...patch })
    }

    async delete(chave: string): Promise<void> {
      this.dados.delete(chave)
    }

    clear(): void {
      this.dados.clear()
    }

    where(campo: string) {
      const todos = () => Array.from(this.dados.values()).map((i) => ({ ...i }))
      return {
        equals: (valor: unknown) => {
          const filtrados = () =>
            todos().filter((item) => (item as Record<string, unknown>)[campo] === valor)
          return {
            toArray: async () => filtrados(),
            count: async () => filtrados().length,
            filter: (pred: (item: T) => boolean) => ({
              toArray: async () => filtrados().filter(pred),
              count: async () => filtrados().filter(pred).length,
            }),
          }
        },
      }
    }
  }

  return {
    tabelas: {
      clientes: new FakeTabela<Record<string, unknown>>('id'),
      dividas: new FakeTabela<Record<string, unknown>>('id'),
      parcelas: new FakeTabela<Record<string, unknown>>('id'),
      pagamentos: new FakeTabela<Record<string, unknown>>('id'),
      empresas: new FakeTabela<Record<string, unknown>>('id'),
      consumos: new FakeTabela<Record<string, unknown>>('id'),
      delecoesPendentes: new FakeTabela<Record<string, unknown>>('id'),
      syncMeta: new FakeTabela<{ chave: string; valor: string }>('chave'),
    },
  }
})

let mockEmpresaAtiva: string | null = 'emp-1'
let mockNuvemAtiva = true
let mockAdapter: CloudAdapter | null = null

vi.mock('../../src/db/db', () => ({
  db: {
    ...tabelas,
    table: (nome: keyof typeof tabelas) => tabelas[nome],
  },
}))

vi.mock('../../src/db/tenant', () => ({
  obterEmpresaAtivaId: () => mockEmpresaAtiva,
}))

vi.mock('../../src/aws/adapters', () => ({
  nuvemAtiva: () => mockNuvemAtiva,
  getCloudAdapter: async () => mockAdapter,
}))

import {
  sincronizar,
  contarPendencias,
  obterStatus,
  agendarSync,
  cancelarSyncAgendado,
} from '../../src/aws/sync'

function criarMockAdapter(): CloudAdapter {
  return {
    nome: 'mock',
    listarClientes: vi.fn().mockResolvedValue([]),
    listarDividas: vi.fn().mockResolvedValue([]),
    listarParcelas: vi.fn().mockResolvedValue([]),
    listarPagamentos: vi.fn().mockResolvedValue([]),
    salvarCliente: vi.fn().mockResolvedValue(undefined),
    salvarDivida: vi.fn().mockResolvedValue(undefined),
    salvarParcela: vi.fn().mockResolvedValue(undefined),
    deletarParcela: vi.fn().mockResolvedValue(undefined),
    criarPagamento: vi.fn().mockResolvedValue(undefined),
    obterEmpresa: vi.fn().mockResolvedValue({
      id: 'emp-1',
      nome: 'Loja A',
      saldoCreditos: 10,
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-01T00:00:00Z',
    }),
    listarEmpresas: vi.fn().mockResolvedValue([]),
    salvarEmpresa: vi.fn().mockResolvedValue(undefined),
    removerEmpresa: vi.fn().mockResolvedValue(undefined),
    listarRecargas: vi.fn().mockResolvedValue([]),
    criarRecarga: vi.fn().mockResolvedValue(undefined),
    listarConsumos: vi.fn().mockResolvedValue([]),
    criarConsumo: vi.fn().mockResolvedValue(undefined),
    listarUsuariosAutorizados: vi.fn().mockResolvedValue([]),
    buscarUsuarioPorEmail: vi.fn().mockResolvedValue(null),
    criarUsuarioAutorizado: vi.fn().mockResolvedValue(undefined),
    removerUsuarioAutorizado: vi.fn().mockResolvedValue(undefined),
  }
}

describe('sync (motor de sincronização)', () => {
  beforeEach(() => {
    for (const t of Object.values(tabelas)) t.clear()
    mockEmpresaAtiva = 'emp-1'
    mockNuvemAtiva = true
    mockAdapter = criarMockAdapter()
    cancelarSyncAgendado()
  })

  afterEach(() => {
    cancelarSyncAgendado()
    vi.useRealTimers()
  })

  it('isola multi-tenant no pull: passa empresaId ao adapter e ignora registros de outra empresa', async () => {
    vi.mocked(mockAdapter!.listarClientes).mockResolvedValueOnce([
      {
        id: 'c-emp1',
        empresaId: 'emp-1',
        nomeCompleto: 'Cliente Certo',
        nomeBusca: 'cliente certo',
        telefone: '111',
        criadoEm: '2026-01-01T00:00:00Z',
        atualizadoEm: '2026-01-01T00:00:00Z',
      },
      {
        id: 'c-emp2',
        empresaId: 'emp-2',
        nomeCompleto: 'Cliente de Outra Empresa',
        nomeBusca: 'cliente de outra empresa',
        telefone: '222',
        criadoEm: '2026-01-01T00:00:00Z',
        atualizadoEm: '2026-01-01T00:00:00Z',
      },
    ])

    await sincronizar()

    expect(mockAdapter!.listarClientes).toHaveBeenCalledWith('emp-1')
    expect(mockAdapter!.listarDividas).toHaveBeenCalledWith('emp-1')
    expect(mockAdapter!.listarParcelas).toHaveBeenCalledWith('emp-1')
    expect(mockAdapter!.listarPagamentos).toHaveBeenCalledWith('emp-1')

    expect(await tabelas.clientes.get('c-emp1')).toBeDefined()
    expect(await tabelas.clientes.get('c-emp2')).toBeUndefined()
  })

  it('propaga deleções de parcelas pendentes e impede ressurreição quando deleção falha', async () => {
    // Caso 1: deleção com sucesso limpa fila.
    await tabelas.delecoesPendentes.put({
      id: 'parc-del-1',
      tabela: 'parcelas',
      empresaId: 'emp-1',
      criadoEm: '2026-01-02T00:00:00Z',
    })

    await sincronizar()

    expect(mockAdapter!.deletarParcela).toHaveBeenCalledWith('parc-del-1')
    expect(await tabelas.delecoesPendentes.get('parc-del-1')).toBeUndefined()

    // Caso 2: deleção falha na nuvem, e o pull ainda traz a parcela antiga -> não deve ressuscitar!
    await tabelas.delecoesPendentes.put({
      id: 'parc-zumbi',
      tabela: 'parcelas',
      empresaId: 'emp-1',
      criadoEm: '2026-01-03T00:00:00Z',
    })
    vi.mocked(mockAdapter!.deletarParcela).mockRejectedValueOnce(new Error('Timeout na nuvem'))
    vi.mocked(mockAdapter!.listarParcelas).mockResolvedValueOnce([
      {
        id: 'parc-zumbi',
        empresaId: 'emp-1',
        dividaId: 'd1',
        clienteId: 'c1',
        numero: 2,
        valor: 50,
        vencimento: '2026-02-10',
        status: 'aberta',
        atualizadoEm: '2026-01-01T00:00:00Z',
      },
    ])

    await sincronizar()

    expect(await tabelas.parcelas.get('parc-zumbi')).toBeUndefined()
    expect(await tabelas.delecoesPendentes.get('parc-zumbi')).toBeDefined()
  })

  it('reconcilia saldo de créditos por delta sem perder recarga feita no backoffice', async () => {
    // Operador offline cadastrou 2 clientes (consumos pendentes = 2; saldo local era 8).
    await tabelas.empresas.put({
      id: 'emp-1',
      nome: 'Loja A',
      saldoCreditos: 8,
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-02T00:00:00Z',
      syncStatus: 'local',
    })
    await tabelas.consumos.put({
      id: 'cons-1',
      empresaId: 'emp-1',
      creditos: 1,
      motivo: 'cliente_cadastrado',
      criadoEm: '2026-01-02T00:00:00Z',
      syncStatus: 'local',
    })
    await tabelas.consumos.put({
      id: 'cons-2',
      empresaId: 'emp-1',
      creditos: 1,
      motivo: 'cliente_cadastrado',
      criadoEm: '2026-01-02T00:01:00Z',
      syncStatus: 'local',
    })

    // Enquanto isso, backoffice recarregou +100 (saldo na nuvem foi de 10 para 110).
    vi.mocked(mockAdapter!.obterEmpresa).mockResolvedValueOnce({
      id: 'emp-1',
      nome: 'Loja A',
      saldoCreditos: 110,
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-02T00:05:00Z',
    })

    await sincronizar()

    expect(mockAdapter!.criarConsumo).toHaveBeenCalledTimes(2)
    // Saldo na nuvem deve ser 110 - 2 = 108 (preservando os +100 da recarga!).
    expect(mockAdapter!.salvarEmpresa).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'emp-1', saldoCreditos: 108 }),
    )
    const empLocal = await tabelas.empresas.get('emp-1')
    expect(empLocal?.saldoCreditos).toBe(108)
    expect(empLocal?.syncStatus).toBe('sincronizado')
  })

  it('atualiza saldo local quando há recarga na nuvem mesmo sem consumos locais', async () => {
    await tabelas.empresas.put({
      id: 'emp-1',
      nome: 'Loja A',
      saldoCreditos: 5,
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-01T00:00:00Z',
      syncStatus: 'sincronizado',
    })
    vi.mocked(mockAdapter!.obterEmpresa).mockResolvedValueOnce({
      id: 'emp-1',
      nome: 'Loja A',
      saldoCreditos: 105,
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-02T00:00:00Z',
    })

    await sincronizar()

    expect(mockAdapter!.salvarEmpresa).not.toHaveBeenCalled()
    expect((await tabelas.empresas.get('emp-1'))?.saldoCreditos).toBe(105)
  })

  it('é resiliente a falha parcial no push: envia itens restantes, executa pull e reporta erro', async () => {
    await tabelas.clientes.put({
      id: 'c-falha',
      empresaId: 'emp-1',
      nomeCompleto: 'Falha',
      nomeBusca: 'falha',
      telefone: '1',
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-01T00:00:00Z',
      syncStatus: 'local',
    })
    await tabelas.clientes.put({
      id: 'c-ok',
      empresaId: 'emp-1',
      nomeCompleto: 'Sucesso',
      nomeBusca: 'sucesso',
      telefone: '2',
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-01T00:00:00Z',
      syncStatus: 'local',
    })

    vi.mocked(mockAdapter!.salvarCliente).mockImplementation(async (item) => {
      if (item.id === 'c-falha') throw new Error('Falha pontual no c-falha')
    })

    await sincronizar()

    expect((await tabelas.clientes.get('c-falha'))?.syncStatus).toBe('local')
    expect((await tabelas.clientes.get('c-ok'))?.syncStatus).toBe('sincronizado')
    expect(mockAdapter!.listarClientes).toHaveBeenCalledWith('emp-1')

    const status = await obterStatus()
    expect(status.ultimoErro).toMatch(/Falha pontual/)
    expect(status.pendencias).toBe(1)
  })

  it('contarPendencias soma clientes, consumos e deleções apenas da empresa ativa', async () => {
    await tabelas.clientes.put({ id: 'c1', empresaId: 'emp-1', syncStatus: 'local' })
    await tabelas.clientes.put({ id: 'c2', empresaId: 'emp-2', syncStatus: 'local' })
    await tabelas.consumos.put({ id: 'cons1', empresaId: 'emp-1', creditos: 1, syncStatus: 'local' })
    await tabelas.delecoesPendentes.put({ id: 'd1', tabela: 'parcelas', empresaId: 'emp-1' })

    expect(await contarPendencias()).toBe(3)
  })

  it('agendarSync faz debounce de múltiplas chamadas em um único ciclo', async () => {
    vi.useFakeTimers()

    agendarSync(500)
    agendarSync(500)
    agendarSync(500)

    await vi.advanceTimersByTimeAsync(499)
    expect(mockAdapter!.listarClientes).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(1)
    expect(mockAdapter!.listarClientes).toHaveBeenCalledTimes(1)
  })
})
