import { describe, it, expect, vi, beforeEach } from 'vitest'
import { montarExtratoCreditos, rotuloMotivoConsumo, rotuloOrigemRecarga } from '../src/domain/creditos'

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
  }
  return {
    tabelas: {
      empresas: new FakeTabela<Record<string, unknown> & { id: string }>(),
      consumos: new FakeTabela<Record<string, unknown> & { id: string }>(),
    },
  }
})

vi.mock('../src/db/db', () => ({
  db: {
    ...tabelas,
    transaction: async (...args: unknown[]) => {
      const fn = args[args.length - 1] as () => Promise<void>
      return fn()
    },
  },
}))

vi.mock('../src/db/tenant', () => ({
  exigirEmpresaAtiva: () => 'emp-1',
  obterEmpresaAtivaId: () => 'emp-1',
}))

vi.mock('../src/aws/sync', () => ({
  agendarSync: vi.fn(),
}))

import { consumirCreditosServicoExtra, SaldoInsuficienteError } from '../src/db/repo'

describe('US-03 — carteira e extrato de créditos extras', () => {
  beforeEach(() => {
    for (const t of Object.values(tabelas)) t.clear()
  })

  it('montarExtratoCreditos ordena recargas, assinaturas e consumos do mais recente ao mais antigo', () => {
    const nomes = new Map([['p-1', 'Maria Silva · Parcela #2']])
    const res = montarExtratoCreditos(
      [
        {
          id: 'r1',
          creditos: 100,
          valorReais: 29.9,
          origem: 'backoffice',
          criadoEm: '2026-06-01T10:00:00Z',
        },
        {
          id: 'r2',
          creditos: 0,
          valorReais: 29.9,
          origem: 'assinatura_mensal',
          criadoEm: '2026-06-03T10:00:00Z',
        },
      ],
      [
        {
          id: 'c1',
          creditos: 1,
          motivo: 'lembrete_whatsapp',
          referenciaId: 'p-1',
          criadoEm: '2026-06-02T14:00:00Z',
        },
      ],
      nomes,
    )

    expect(res.totalCreditosRecarregados).toBe(100)
    expect(res.totalCreditosConsumidos).toBe(1)
    expect(res.movimentos.map((m) => m.tipo)).toEqual(['assinatura', 'consumo', 'recarga'])
    expect(res.movimentos[1].subtitulo).toBe('Maria Silva · Parcela #2')
    expect(res.movimentos[1].creditosDelta).toBe(-1)
    expect(rotuloMotivoConsumo('lembrete_whatsapp')).toMatch(/WhatsApp/i)
    expect(rotuloOrigemRecarga('assinatura_anual')).toMatch(/12 meses/i)
  })

  it('consumirCreditosServicoExtra debita atomicamente e bloqueia quando saldo é insuficiente', async () => {
    await tabelas.empresas.add({
      id: 'emp-1',
      nome: 'Loja A',
      saldoCreditos: 1,
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-01T00:00:00Z',
      syncStatus: 'sincronizado',
    })

    const consumo = await consumirCreditosServicoExtra({
      creditos: 1,
      motivo: 'lembrete_whatsapp',
      referenciaId: 'parc-1',
    })
    expect(consumo.motivo).toBe('lembrete_whatsapp')
    expect((await tabelas.empresas.get('emp-1'))?.saldoCreditos).toBe(0)
    expect(tabelas.consumos.todos()).toHaveLength(1)

    await expect(
      consumirCreditosServicoExtra({
        creditos: 1,
        motivo: 'lembrete_whatsapp',
        referenciaId: 'parc-2',
      }),
    ).rejects.toBeInstanceOf(SaldoInsuficienteError)
    expect(tabelas.consumos.todos()).toHaveLength(1)
  })
})
