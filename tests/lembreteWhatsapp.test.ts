import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  formatarSeloLembreteEnviado,
  jaEnviouLembreteHoje,
  montarMensagemLembreteCobranca,
  normalizarTelefoneWhatsappBR,
} from '../src/domain/lembreteWhatsapp'
import type { Cliente, Divida, Parcela } from '../src/db/types'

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
      parcelas: new FakeTabela<Record<string, unknown> & { id: string }>(),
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

import { enviarLembreteWhatsappParcela } from '../src/services/lembreteWhatsapp'
import { SaldoInsuficienteError } from '../src/db/repo'

const clienteBase: Cliente = {
  id: 'cli-1',
  empresaId: 'emp-1',
  nomeCompleto: 'Maria Silva',
  nomeBusca: 'maria silva',
  telefone: '(11) 98888-7777',
  criadoEm: '2026-01-01T00:00:00Z',
  atualizadoEm: '2026-01-01T00:00:00Z',
  syncStatus: 'sincronizado',
}

const dividaBase: Divida = {
  id: 'div-1',
  empresaId: 'emp-1',
  clienteId: 'cli-1',
  descricao: 'Plano mensal',
  valorTotal: 150,
  numeroParcelas: 1,
  diaVencimento: 10,
  primeiraData: '2026-06-10',
  recorrente: true,
  status: 'ativa',
  criadoEm: '2026-01-01T00:00:00Z',
  atualizadoEm: '2026-01-01T00:00:00Z',
  syncStatus: 'sincronizado',
}

const parcelaBase: Parcela = {
  id: 'parc-1',
  empresaId: 'emp-1',
  dividaId: 'div-1',
  clienteId: 'cli-1',
  numero: 2,
  valor: 150,
  vencimento: '2026-06-10',
  status: 'aberta',
  atualizadoEm: '2026-01-01T00:00:00Z',
  syncStatus: 'sincronizado',
}

describe('US-04 — lembrete de cobrança via WhatsApp por crédito', () => {
  beforeEach(async () => {
    for (const t of Object.values(tabelas)) t.clear()
    await tabelas.empresas.add({
      id: 'emp-1',
      nome: 'Loja Central',
      plano: 'essencial',
      statusAssinatura: 'ativa',
      saldoCreditos: 5,
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-01T00:00:00Z',
      syncStatus: 'sincronizado',
    })
    await tabelas.parcelas.add({ ...parcelaBase })
  })

  it('normaliza telefone brasileiro e monta mensagem padronizada conforme vencimento', () => {
    expect(normalizarTelefoneWhatsappBR('(11) 98888-7777')).toBe('5511988887777')
    expect(normalizarTelefoneWhatsappBR('5511988887777')).toBe('5511988887777')
    expect(normalizarTelefoneWhatsappBR('12345')).toBeNull()

    const msgHoje = montarMensagemLembreteCobranca({
      nomeCliente: 'Maria Silva',
      nomeEmpresa: 'Loja Central',
      valor: 150,
      vencimentoISO: '2026-06-10',
      numeroParcela: 2,
      descricaoDivida: 'Plano mensal',
      hojeISO: '2026-06-10',
    })
    expect(msgHoje).toContain('Maria Silva')
    expect(msgHoje).toContain('Loja Central')
    expect(msgHoje).toContain('vence hoje (10/06/2026)')

    const selo = formatarSeloLembreteEnviado('2026-06-10T14:35:00')
    expect(selo).toBe('Lembrete enviado em 10/06 às 14:35')
    expect(jaEnviouLembreteHoje('2026-06-10T14:35:00', '2026-06-10')).toBe(true)
    expect(jaEnviouLembreteHoje('2026-06-09T14:35:00', '2026-06-10')).toBe(false)
  })

  it('envia lembrete, debita 1 crédito, registra consumo e grava ultimoLembreteEm na parcela', async () => {
    const provedor = vi.fn().mockResolvedValue({ modo: 'api' as const })

    const res = await enviarLembreteWhatsappParcela({
      cliente: clienteBase,
      divida: dividaBase,
      parcela: parcelaBase,
      provedor,
      hojeISO: '2026-06-10',
    })

    expect(provedor).toHaveBeenCalledTimes(1)
    expect(res.modo).toBe('api')
    expect((await tabelas.empresas.get('emp-1'))?.saldoCreditos).toBe(4)
    expect(tabelas.consumos.todos()).toHaveLength(1)
    expect(tabelas.consumos.todos()[0]).toMatchObject({
      motivo: 'lembrete_whatsapp',
      referenciaId: 'parc-1',
      creditos: 1,
    })
    expect((await tabelas.parcelas.get('parc-1'))?.ultimoLembreteEm).toBe(res.enviadoEm)
  })

  it('não debita crédito se telefone for inválido, saldo for 0 ou se já enviou hoje', async () => {
    const provedor = vi.fn().mockResolvedValue({ modo: 'api' as const })

    // Telefone inválido
    await expect(
      enviarLembreteWhatsappParcela({
        cliente: { ...clienteBase, telefone: '123' },
        divida: dividaBase,
        parcela: parcelaBase,
        provedor,
        hojeISO: '2026-06-10',
      }),
    ).rejects.toThrow(/telefone/i)

    // Já enviado hoje
    await expect(
      enviarLembreteWhatsappParcela({
        cliente: clienteBase,
        divida: dividaBase,
        parcela: { ...parcelaBase, ultimoLembreteEm: '2026-06-10T09:00:00' },
        provedor,
        hojeISO: '2026-06-10',
      }),
    ).rejects.toThrow(/já foi enviado/i)

    // Saldo 0
    await tabelas.empresas.update('emp-1', { saldoCreditos: 0 })
    await expect(
      enviarLembreteWhatsappParcela({
        cliente: clienteBase,
        divida: dividaBase,
        parcela: parcelaBase,
        provedor,
        hojeISO: '2026-06-10',
      }),
    ).rejects.toBeInstanceOf(SaldoInsuficienteError)

    expect(provedor).not.toHaveBeenCalled()
    expect(tabelas.consumos.todos()).toHaveLength(0)
  })

  it('não debita crédito quando a API externa falha por erro de rede', async () => {
    const provedorComErro = vi.fn().mockRejectedValue(new Error('Falha de rede na API WhatsApp'))

    await expect(
      enviarLembreteWhatsappParcela({
        cliente: clienteBase,
        divida: dividaBase,
        parcela: parcelaBase,
        provedor: provedorComErro,
        hojeISO: '2026-06-10',
      }),
    ).rejects.toThrow(/Falha de rede/)

    expect((await tabelas.empresas.get('emp-1'))?.saldoCreditos).toBe(5)
    expect(tabelas.consumos.todos()).toHaveLength(0)
    expect((await tabelas.parcelas.get('parc-1'))?.ultimoLembreteEm).toBeUndefined()
  })
})
