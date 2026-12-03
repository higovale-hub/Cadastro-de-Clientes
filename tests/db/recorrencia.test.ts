import { describe, it, expect, vi, beforeEach } from 'vitest'

const { tabelas } = vi.hoisted(() => {
  class FakeTabela<T extends { id: string }> {
    dados = new Map<string, T>()

    async get(id: string): Promise<T | undefined> {
      const item = this.dados.get(id)
      return item ? { ...item } : undefined
    }

    async add(item: T): Promise<void> {
      this.dados.set(item.id, { ...item })
    }

    async bulkAdd(itens: T[]): Promise<void> {
      for (const item of itens) this.dados.set(item.id, { ...item })
    }

    async bulkPut(itens: T[]): Promise<void> {
      for (const item of itens) this.dados.set(item.id, { ...item })
    }

    async bulkDelete(ids: string[]): Promise<void> {
      for (const id of ids) this.dados.delete(id)
    }

    async update(id: string, patch: Partial<T>): Promise<void> {
      const atual = this.dados.get(id)
      if (!atual) return
      this.dados.set(id, { ...atual, ...patch })
    }

    todos(): T[] {
      return Array.from(this.dados.values()).map((i) => ({ ...i }))
    }

    clear(): void {
      this.dados.clear()
    }

    where(campo: string) {
      return {
        equals: (valor: unknown) => {
          const filtrados = () =>
            this.todos().filter((item) => (item as Record<string, unknown>)[campo] === valor)
          return {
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
      clientes: new FakeTabela<Record<string, unknown> & { id: string }>(),
      empresas: new FakeTabela<Record<string, unknown> & { id: string }>(),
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
}))

vi.mock('../../src/aws/sync', () => ({
  agendarSync: vi.fn(),
}))

import {
  criarDivida,
  baixarParcela,
  baixarDividaInteira,
  editarDivida,
  listarParcelasDaDivida,
} from '../../src/db/repo'

describe('dívida com mensalidade recorrente (repositório)', () => {
  beforeEach(async () => {
    for (const t of Object.values(tabelas)) t.clear()
    await tabelas.empresas.add({
      id: 'emp-1',
      nome: 'Loja Teste',
      plano: 'essencial',
      statusAssinatura: 'ativa',
      saldoCreditos: 10,
      criadoEm: '2026-01-01T00:00:00.000Z',
      atualizadoEm: '2026-01-01T00:00:00.000Z',
      syncStatus: 'sincronizado',
    })
    await tabelas.clientes.add({
      id: 'cli-1',
      empresaId: 'emp-1',
      nomeCompleto: 'Maria Silva',
      nomeBusca: 'maria silva',
      telefone: '11999999999',
      criadoEm: '2026-01-01T00:00:00.000Z',
      atualizadoEm: '2026-01-01T00:00:00.000Z',
      syncStatus: 'local',
    })
  })

  it('cria mensalidade recorrente com 1 parcela inicial e gera a próxima ao dar baixa', async () => {
    const divida = await criarDivida('cli-1', {
      descricao: 'Plano mensal',
      valorTotal: 150,
      numeroParcelas: 10, // ignorado quando recorrente = true
      diaVencimento: 10,
      primeiraData: '2026-05-10',
      recorrente: true,
    })

    expect(divida.recorrente).toBe(true)
    expect(divida.numeroParcelas).toBe(1)

    const iniciais = await listarParcelasDaDivida(divida.id)
    expect(iniciais).toHaveLength(1)
    expect(iniciais[0]).toMatchObject({ numero: 1, valor: 150, vencimento: '2026-05-10', status: 'aberta' })

    const proxima = await baixarParcela(iniciais[0].id, '2026-05-10T12:00:00.000Z')
    expect(proxima).toMatchObject({
      numero: 2,
      valor: 150,
      vencimento: '2026-06-10',
      status: 'aberta',
    })

    const dividaAtual = await tabelas.dividas.get(divida.id)
    expect(dividaAtual?.status).toBe('ativa')
    expect(dividaAtual?.numeroParcelas).toBe(2)

    const todas = await listarParcelasDaDivida(divida.id)
    expect(todas).toHaveLength(2)
    expect(todas[0].status).toBe('paga')
    expect(todas[1].status).toBe('aberta')
  })

  it('encerrar a recorrência via baixarDividaInteira quita a dívida sem gerar novas mensalidades', async () => {
    const divida = await criarDivida('cli-1', {
      descricao: 'Internet',
      valorTotal: 100,
      numeroParcelas: 1,
      diaVencimento: 5,
      primeiraData: '2026-05-05',
      recorrente: true,
    })

    await baixarDividaInteira(divida.id, '2026-05-05T10:00:00.000Z')

    const dividaAtual = await tabelas.dividas.get(divida.id)
    expect(dividaAtual?.status).toBe('quitada')

    const todas = await listarParcelasDaDivida(divida.id)
    expect(todas).toHaveLength(1)
    expect(todas[0].status).toBe('paga')
  })

  it('editarDivida recorrente preserva pagas e atualiza o valor mensal e próximo vencimento', async () => {
    const divida = await criarDivida('cli-1', {
      descricao: 'Academia',
      valorTotal: 80,
      numeroParcelas: 1,
      diaVencimento: 15,
      primeiraData: '2026-05-15',
      recorrente: true,
    })

    const [p1] = await listarParcelasDaDivida(divida.id)
    await baixarParcela(p1.id)

    await editarDivida(divida.id, {
      descricao: 'Academia Plus',
      novoValorAberto: 95,
      numeroParcelasAbertas: 5, // forçado para 1 quando recorrente = true
      diaVencimento: 20,
      primeiraData: '2026-06-20',
      recorrente: true,
    })

    const dividaAtual = await tabelas.dividas.get(divida.id)
    expect(dividaAtual?.valorTotal).toBe(95)
    expect(dividaAtual?.diaVencimento).toBe(20)
    expect(dividaAtual?.recorrente).toBe(true)

    const parcelas = await listarParcelasDaDivida(divida.id)
    expect(parcelas).toHaveLength(2)
    expect(parcelas[0]).toMatchObject({ numero: 1, valor: 80, status: 'paga' })
    expect(parcelas[1]).toMatchObject({ numero: 2, valor: 95, vencimento: '2026-06-20', status: 'aberta' })

    // Alteração de dívida debita 1 token e registra consumo auditável
    const empAtual = await tabelas.empresas.get('emp-1')
    expect(empAtual?.saldoCreditos).toBe(9)
    expect(tabelas.consumos.todos()).toHaveLength(1)
    expect(tabelas.consumos.todos()[0]).toMatchObject({
      motivo: 'edicao_divida',
      referenciaId: divida.id,
      creditos: 1,
    })
  })
})
