import { describe, it, expect, vi, beforeEach } from 'vitest'

const { tabelas } = vi.hoisted(() => {
  class FakeTabela<T extends { id: string }> {
    dados = new Map<string, T>()
    async get(id: string) {
      const i = this.dados.get(id)
      return i ? { ...i } : undefined
    }
    async add(item: T) {
      this.dados.set(item.id, { ...item })
    }
    async bulkAdd(itens: T[]) {
      for (const i of itens) this.dados.set(i.id, { ...i })
    }
    async bulkPut(itens: T[]) {
      for (const i of itens) this.dados.set(i.id, { ...i })
    }
    async bulkDelete(ids: string[]) {
      for (const id of ids) this.dados.delete(id)
    }
    async update(id: string, patch: Partial<T>) {
      const a = this.dados.get(id)
      if (a) this.dados.set(id, { ...a, ...patch })
    }
    todos() {
      return Array.from(this.dados.values()).map((i) => ({ ...i }))
    }
    clear() {
      this.dados.clear()
    }
    where(campo: string) {
      return {
        equals: (valor: unknown) => {
          const filtrados = () =>
            this.todos().filter((item) => (item as Record<string, unknown>)[campo] === valor)
          return {
            count: async () => filtrados().length,
            toArray: async () => filtrados(),
            filter: (pred: (item: T) => boolean) => ({
              toArray: async () => filtrados().filter(pred),
            }),
          }
        },
      }
    }
  }

  return {
    tabelas: {
      empresas: new FakeTabela<Record<string, unknown> & { id: string }>(),
      clientes: new FakeTabela<Record<string, unknown> & { id: string }>(),
      dividas: new FakeTabela<Record<string, unknown> & { id: string }>(),
      parcelas: new FakeTabela<Record<string, unknown> & { id: string }>(),
      pagamentos: new FakeTabela<Record<string, unknown> & { id: string }>(),
      consumos: new FakeTabela<Record<string, unknown> & { id: string }>(),
      delecoesPendentes: new FakeTabela<Record<string, unknown> & { id: string }>(),
    },
  }
})

vi.mock('../../src/db/db', () => ({
  db: {
    ...tabelas,
    transaction: async (...args: unknown[]) => {
      const fn = args[args.length - 1] as () => Promise<void>
      return fn()
    },
  },
}))

vi.mock('../../src/db/tenant', () => ({
  exigirEmpresaAtiva: () => 'emp-1',
  obterEmpresaAtivaId: () => 'emp-1',
}))

vi.mock('../../src/aws/sync', () => ({
  agendarSync: vi.fn(),
}))

import {
  AssinaturaBloqueadaError,
  baixarParcela,
  criarCliente,
  criarDivida,
  editarDivida,
  LimitePlanoError,
  SaldoInsuficienteError,
} from '../../src/db/repo'

describe('US-01 — regras de assinatura mensal no repositório', () => {
  beforeEach(() => {
    for (const t of Object.values(tabelas)) t.clear()
  })

  it('empresa no plano Essencial ativa cadastra cliente sem debitar saldoCreditos mesmo com saldo 0', async () => {
    await tabelas.empresas.add({
      id: 'emp-1',
      nome: 'Loja Essencial',
      plano: 'essencial',
      statusAssinatura: 'ativa',
      saldoCreditos: 0,
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-01T00:00:00Z',
      syncStatus: 'sincronizado',
    })

    const cli = await criarCliente({ nomeCompleto: 'Ana Paula', telefone: '11988887777' })
    expect(cli.nomeCompleto).toBe('Ana Paula')

    const emp = await tabelas.empresas.get('emp-1')
    expect(emp?.saldoCreditos).toBe(0)
    expect(tabelas.consumos.todos()).toHaveLength(0)
  })

  it('empresa no plano Grátis bloqueia o 16º cliente com LimitePlanoError', async () => {
    await tabelas.empresas.add({
      id: 'emp-1',
      nome: 'Loja Grátis',
      plano: 'gratis',
      statusAssinatura: 'ativa',
      saldoCreditos: 0,
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-01T00:00:00Z',
      syncStatus: 'sincronizado',
    })

    for (let i = 1; i <= 15; i++) {
      await criarCliente({ nomeCompleto: `Cliente ${i}`, telefone: '11999990000' })
    }

    await expect(
      criarCliente({ nomeCompleto: 'Cliente 16', telefone: '11999990000' }),
    ).rejects.toBeInstanceOf(LimitePlanoError)
  })

  it('empresa suspensa bloqueia novos clientes/dívidas mas permite baixar parcela existente', async () => {
    await tabelas.empresas.add({
      id: 'emp-1',
      nome: 'Loja Suspensa',
      plano: 'essencial',
      statusAssinatura: 'suspensa',
      saldoCreditos: 10,
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-01T00:00:00Z',
      syncStatus: 'sincronizado',
    })
    await tabelas.clientes.add({
      id: 'cli-1',
      empresaId: 'emp-1',
      nomeCompleto: 'João',
      nomeBusca: 'joao',
      telefone: '11999990000',
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-01T00:00:00Z',
      syncStatus: 'sincronizado',
    })
    await tabelas.dividas.add({
      id: 'div-1',
      empresaId: 'emp-1',
      clienteId: 'cli-1',
      valorTotal: 100,
      numeroParcelas: 1,
      diaVencimento: 10,
      primeiraData: '2026-05-10',
      status: 'ativa',
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-01T00:00:00Z',
      syncStatus: 'sincronizado',
    })
    await tabelas.parcelas.add({
      id: 'parc-1',
      empresaId: 'emp-1',
      dividaId: 'div-1',
      clienteId: 'cli-1',
      numero: 1,
      valor: 100,
      vencimento: '2026-05-10',
      status: 'aberta',
      atualizadoEm: '2026-01-01T00:00:00Z',
      syncStatus: 'sincronizado',
    })

    await expect(
      criarCliente({ nomeCompleto: 'Novo', telefone: '11988887777' }),
    ).rejects.toBeInstanceOf(AssinaturaBloqueadaError)

    await expect(
      criarDivida('cli-1', {
        valorTotal: 50,
        numeroParcelas: 1,
        diaVencimento: 10,
        primeiraData: '2026-06-10',
      }),
    ).rejects.toBeInstanceOf(AssinaturaBloqueadaError)

    // Baixa de parcela continua liberada no modo somente leitura.
    await baixarParcela('parc-1', '2026-06-01T10:00:00Z')
    expect((await tabelas.parcelas.get('parc-1'))?.status).toBe('paga')
  })

  it('editarDivida debita 1 token atomicamente, registra ConsumoCredito e preserva parcelas pagas', async () => {
    await tabelas.empresas.add({
      id: 'emp-1',
      nome: 'Loja Grátis',
      plano: 'gratis',
      statusAssinatura: 'ativa',
      saldoCreditos: 3,
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-01T00:00:00Z',
      syncStatus: 'sincronizado',
    })
    await tabelas.clientes.add({
      id: 'cli-1',
      empresaId: 'emp-1',
      nomeCompleto: 'Carlos Lima',
      nomeBusca: 'carlos lima',
      telefone: '11999990000',
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-01T00:00:00Z',
      syncStatus: 'sincronizado',
    })
    await tabelas.dividas.add({
      id: 'div-1',
      empresaId: 'emp-1',
      clienteId: 'cli-1',
      descricao: 'Compra antiga',
      valorTotal: 200,
      numeroParcelas: 2,
      diaVencimento: 10,
      primeiraData: '2026-05-10',
      status: 'ativa',
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-01T00:00:00Z',
      syncStatus: 'sincronizado',
    })
    await tabelas.parcelas.bulkAdd([
      {
        id: 'parc-1',
        empresaId: 'emp-1',
        dividaId: 'div-1',
        clienteId: 'cli-1',
        numero: 1,
        valor: 100,
        vencimento: '2026-05-10',
        status: 'paga',
        pagoEm: '2026-05-10T10:00:00Z',
        atualizadoEm: '2026-05-10T10:00:00Z',
        syncStatus: 'sincronizado',
      },
      {
        id: 'parc-2',
        empresaId: 'emp-1',
        dividaId: 'div-1',
        clienteId: 'cli-1',
        numero: 2,
        valor: 100,
        vencimento: '2026-06-10',
        status: 'aberta',
        atualizadoEm: '2026-01-01T00:00:00Z',
        syncStatus: 'sincronizado',
      },
    ])

    await editarDivida('div-1', {
      descricao: 'Compra revisada',
      novoValorAberto: 150,
      numeroParcelasAbertas: 2,
      diaVencimento: 15,
      primeiraData: '2026-06-15',
    })

    const emp = await tabelas.empresas.get('emp-1')
    expect(emp?.saldoCreditos).toBe(2)

    const consumos = tabelas.consumos.todos()
    expect(consumos).toHaveLength(1)
    expect(consumos[0]).toMatchObject({
      empresaId: 'emp-1',
      creditos: 1,
      motivo: 'edicao_divida',
      referenciaId: 'div-1',
      syncStatus: 'local',
    })

    const parcelas = tabelas.parcelas.todos()
    expect(parcelas).toHaveLength(3)
    expect(parcelas.find((p) => p.id === 'parc-1')?.status).toBe('paga')
    expect(tabelas.delecoesPendentes.todos().map((d) => d.id)).toEqual(['parc-2'])
  })

  it('editarDivida bloqueia com SaldoInsuficienteError sem alterar dívida nem saldo quando saldoCreditos = 0', async () => {
    await tabelas.empresas.add({
      id: 'emp-1',
      nome: 'Loja Sem Saldo',
      plano: 'essencial',
      statusAssinatura: 'ativa',
      saldoCreditos: 0,
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-01T00:00:00Z',
      syncStatus: 'sincronizado',
    })
    await tabelas.dividas.add({
      id: 'div-1',
      empresaId: 'emp-1',
      clienteId: 'cli-1',
      descricao: 'Original',
      valorTotal: 100,
      numeroParcelas: 1,
      diaVencimento: 10,
      primeiraData: '2026-05-10',
      status: 'ativa',
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-01T00:00:00Z',
      syncStatus: 'sincronizado',
    })
    await tabelas.parcelas.add({
      id: 'parc-1',
      empresaId: 'emp-1',
      dividaId: 'div-1',
      clienteId: 'cli-1',
      numero: 1,
      valor: 100,
      vencimento: '2026-05-10',
      status: 'aberta',
      atualizadoEm: '2026-01-01T00:00:00Z',
      syncStatus: 'sincronizado',
    })

    await expect(
      editarDivida('div-1', {
        descricao: 'Tentativa',
        novoValorAberto: 120,
        numeroParcelasAbertas: 1,
        diaVencimento: 10,
        primeiraData: '2026-05-10',
      }),
    ).rejects.toBeInstanceOf(SaldoInsuficienteError)

    expect((await tabelas.dividas.get('div-1'))?.descricao).toBe('Original')
    expect((await tabelas.empresas.get('emp-1'))?.saldoCreditos).toBe(0)
    expect(tabelas.consumos.todos()).toHaveLength(0)
  })

  it('editarDivida prioriza AssinaturaBloqueadaError sobre saldo quando assinatura está suspensa', async () => {
    await tabelas.empresas.add({
      id: 'emp-1',
      nome: 'Loja Suspensa',
      plano: 'profissional',
      statusAssinatura: 'suspensa',
      saldoCreditos: 10,
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-01T00:00:00Z',
      syncStatus: 'sincronizado',
    })
    await tabelas.dividas.add({
      id: 'div-1',
      empresaId: 'emp-1',
      clienteId: 'cli-1',
      descricao: 'Original',
      valorTotal: 100,
      numeroParcelas: 1,
      diaVencimento: 10,
      primeiraData: '2026-05-10',
      status: 'ativa',
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-01T00:00:00Z',
      syncStatus: 'sincronizado',
    })

    await expect(
      editarDivida('div-1', {
        descricao: 'Nova',
        novoValorAberto: 200,
        numeroParcelasAbertas: 2,
        diaVencimento: 10,
        primeiraData: '2026-05-10',
      }),
    ).rejects.toBeInstanceOf(AssinaturaBloqueadaError)

    expect((await tabelas.empresas.get('emp-1'))?.saldoCreditos).toBe(10)
    expect(tabelas.consumos.todos()).toHaveLength(0)
  })
})
