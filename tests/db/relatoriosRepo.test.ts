import { describe, it, expect, vi, beforeEach } from 'vitest'

const { tabelas, mockEmpresaAtiva } = vi.hoisted(() => {
  class FakeTabela<T extends { id: string; empresaId?: string }> {
    dados = new Map<string, T>()
    async add(item: T) {
      this.dados.set(item.id, { ...item })
    }
    clear() {
      this.dados.clear()
    }
    where(campo: string) {
      return {
        equals: (valor: unknown) => ({
          toArray: async () =>
            Array.from(this.dados.values()).filter(
              (item) => (item as Record<string, unknown>)[campo] === valor,
            ),
        }),
      }
    }
  }

  return {
    mockEmpresaAtiva: { current: 'emp-1' as string | null },
    tabelas: {
      clientes: new FakeTabela<Record<string, unknown> & { id: string }>(),
      dividas: new FakeTabela<Record<string, unknown> & { id: string }>(),
      parcelas: new FakeTabela<Record<string, unknown> & { id: string }>(),
      pagamentos: new FakeTabela<Record<string, unknown> & { id: string }>(),
    },
  }
})

vi.mock('../../src/db/db', () => ({
  db: tabelas,
}))

vi.mock('../../src/db/tenant', () => ({
  exigirEmpresaAtiva: () => mockEmpresaAtiva.current ?? 'emp-1',
  obterEmpresaAtivaId: () => mockEmpresaAtiva.current,
}))

vi.mock('../../src/aws/sync', () => ({
  agendarSync: vi.fn(),
}))

import { carregarBaseRelatorios } from '../../src/db/repo'

describe('carregarBaseRelatorios — isolamento multi-tenant e modo offline', () => {
  beforeEach(() => {
    mockEmpresaAtiva.current = 'emp-1'
    for (const t of Object.values(tabelas)) t.clear()
  })

  it('retorna apenas os registros da empresa ativa sem vazar dados de outros tenants', async () => {
    await tabelas.clientes.add({ id: 'c1', empresaId: 'emp-1', nomeCompleto: 'Cliente A' })
    await tabelas.clientes.add({ id: 'c2', empresaId: 'emp-2', nomeCompleto: 'Cliente Outro Tenant' })
    await tabelas.dividas.add({ id: 'd1', empresaId: 'emp-1', clienteId: 'c1' })
    await tabelas.dividas.add({ id: 'd2', empresaId: 'emp-2', clienteId: 'c2' })
    await tabelas.parcelas.add({ id: 'p1', empresaId: 'emp-1', dividaId: 'd1', clienteId: 'c1' })
    await tabelas.parcelas.add({ id: 'p2', empresaId: 'emp-2', dividaId: 'd2', clienteId: 'c2' })
    await tabelas.pagamentos.add({ id: 'pg1', empresaId: 'emp-1', parcelaId: 'p1' })
    await tabelas.pagamentos.add({ id: 'pg2', empresaId: 'emp-2', parcelaId: 'p2' })

    const base = await carregarBaseRelatorios()
    expect(base.clientes.map((c) => c.id)).toEqual(['c1'])
    expect(base.dividas.map((d) => d.id)).toEqual(['d1'])
    expect(base.parcelas.map((p) => p.id)).toEqual(['p1'])
    expect(base.pagamentos.map((pg) => pg.id)).toEqual(['pg1'])
  })

  it('retorna base vazia com segurança quando não há empresa ativa', async () => {
    mockEmpresaAtiva.current = null
    const base = await carregarBaseRelatorios()
    expect(base).toEqual({ clientes: [], dividas: [], parcelas: [], pagamentos: [] })
  })
})
