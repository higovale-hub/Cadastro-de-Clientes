// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import {
  listarVencimentosDoDia,
  montarResumoNotificacaoDia,
  somarVencimentosDoDia,
} from '../src/domain/notificacoes'
import {
  definirNotificacoesHabilitadas,
  limparHistoricoNotificacoes,
  verificarENotificarVencimentosHoje,
} from '../src/services/notificacoes'
import type { Cliente, Divida, Parcela } from '../src/db/types'

function criarCliente(id: string, nomeCompleto: string): Cliente {
  return {
    id,
    empresaId: 'emp-1',
    nomeCompleto,
    nomeBusca: nomeCompleto.toLowerCase(),
    telefone: '11999999999',
    criadoEm: '2026-01-01T00:00:00.000Z',
    atualizadoEm: '2026-01-01T00:00:00.000Z',
    syncStatus: 'local',
  }
}

function criarDivida(id: string, clienteId: string, extra: Partial<Divida> = {}): Divida {
  return {
    id,
    empresaId: 'emp-1',
    clienteId,
    descricao: extra.descricao,
    valorTotal: extra.valorTotal ?? 100,
    numeroParcelas: extra.numeroParcelas ?? 1,
    diaVencimento: extra.diaVencimento ?? 10,
    primeiraData: extra.primeiraData ?? '2026-05-10',
    recorrente: extra.recorrente,
    status: 'ativa',
    criadoEm: '2026-01-01T00:00:00.000Z',
    atualizadoEm: '2026-01-01T00:00:00.000Z',
    syncStatus: 'local',
  }
}

function criarParcela(
  id: string,
  dividaId: string,
  clienteId: string,
  vencimento: string,
  extra: Partial<Parcela> = {},
): Parcela {
  return {
    id,
    empresaId: 'emp-1',
    dividaId,
    clienteId,
    numero: extra.numero ?? 1,
    valor: extra.valor ?? 100,
    vencimento,
    status: extra.status ?? 'aberta',
    atualizadoEm: '2026-01-01T00:00:00.000Z',
    syncStatus: 'local',
  }
}

describe('notificações de vencimento (domínio)', () => {
  it('filtra apenas parcelas abertas vencendo exatamente hoje e ordena por nome do cliente', () => {
    const clientes = [criarCliente('c2', 'Carlos Souza'), criarCliente('c1', 'Ana Lima')]
    const dividas = [
      criarDivida('d1', 'c1', { descricao: 'Plano mensal', recorrente: true }),
      criarDivida('d2', 'c2', { descricao: 'Compra loja' }),
    ]
    const parcelas = [
      criarParcela('p1', 'd2', 'c2', '2026-05-10', { valor: 200 }),
      criarParcela('p2', 'd1', 'c1', '2026-05-10', { valor: 89.9 }),
      criarParcela('p3', 'd1', 'c1', '2026-05-10', { valor: 50, status: 'paga' }), // paga -> ignora
      criarParcela('p4', 'd2', 'c2', '2026-05-09', { valor: 40 }), // ontem -> ignora
      criarParcela('p5', 'd2', 'c2', '2026-05-11', { valor: 60 }), // amanhã -> ignora
    ]

    const itens = listarVencimentosDoDia(clientes, dividas, parcelas, '2026-05-10')
    expect(itens).toHaveLength(2)
    expect(itens[0]).toMatchObject({
      parcelaId: 'p2',
      clienteNome: 'Ana Lima',
      descricaoDivida: 'Plano mensal',
      recorrente: true,
      valor: 89.9,
    })
    expect(itens[1]).toMatchObject({
      parcelaId: 'p1',
      clienteNome: 'Carlos Souza',
      valor: 200,
    })
    expect(somarVencimentosDoDia(itens)).toBeCloseTo(289.9, 2)
  })

  it('monta resumo para 0, 1 ou múltiplas dívidas vencendo hoje', () => {
    expect(montarResumoNotificacaoDia([])).toBeNull()

    const c1 = criarCliente('c1', 'Ana Lima')
    const c2 = criarCliente('c2', 'Bruno Dias')
    const c3 = criarCliente('c3', 'Carla Reis')
    const d1 = criarDivida('d1', 'c1', { descricao: 'Mensalidade', recorrente: true })
    const d2 = criarDivida('d2', 'c2')
    const d3 = criarDivida('d3', 'c3')

    const um = listarVencimentosDoDia(
      [c1],
      [d1],
      [criarParcela('p1', 'd1', 'c1', '2026-05-10', { valor: 120 })],
      '2026-05-10',
    )
    const resumoUm = montarResumoNotificacaoDia(um)
    expect(resumoUm?.titulo).toBe('Dívida vence hoje')
    expect(resumoUm?.corpo).toContain('Ana Lima — Mensalidade')
    expect(resumoUm?.corpo).toContain('120,00')
    expect(resumoUm?.urlAlvo).toBe('/clientes/c1')

    const varios = listarVencimentosDoDia(
      [c1, c2, c3],
      [d1, d2, d3],
      [
        criarParcela('p1', 'd1', 'c1', '2026-05-10', { valor: 100 }),
        criarParcela('p2', 'd2', 'c2', '2026-05-10', { valor: 50 }),
        criarParcela('p3', 'd3', 'c3', '2026-05-10', { valor: 25 }),
      ],
      '2026-05-10',
    )
    const resumoVarios = montarResumoNotificacaoDia(varios)
    expect(resumoVarios?.titulo).toBe('3 dívidas vencem hoje')
    expect(resumoVarios?.corpo).toContain('175,00')
    expect(resumoVarios?.corpo).toContain('Ana Lima, Bruno Dias (+1)')
    expect(resumoVarios?.urlAlvo).toBe('/clientes')
  })
})

describe('serviço de notificações nativas', () => {
  const originalNotification = window.Notification

  beforeEach(() => {
    window.localStorage.clear()
    limparHistoricoNotificacoes()
    definirNotificacoesHabilitadas(true)
  })

  afterEach(() => {
    Object.defineProperty(window, 'Notification', {
      value: originalNotification,
      configurable: true,
      writable: true,
    })
  })

  it('dispara notificação nativa uma única vez no mesmo dia e volta a notificar em novo dia ou nova parcela', async () => {
    const instancias: Array<{ titulo: string; opcoes?: NotificationOptions }> = []
    class FakeNotification {
      static permission: NotificationPermission = 'granted'
      static requestPermission = vi.fn().mockResolvedValue('granted')
      onclick: (() => void) | null = null
      close = vi.fn()
      constructor(titulo: string, opcoes?: NotificationOptions) {
        instancias.push({ titulo, opcoes })
      }
    }

    Object.defineProperty(window, 'Notification', {
      value: FakeNotification,
      configurable: true,
      writable: true,
    })

    const item1 = {
      parcelaId: 'p1',
      dividaId: 'd1',
      clienteId: 'c1',
      clienteNome: 'Ana Lima',
      recorrente: false,
      numeroParcela: 1,
      valor: 100,
      vencimento: '2026-05-10',
    }

    // 1ª execução no dia -> dispara
    expect(await verificarENotificarVencimentosHoje('emp-1', [item1], '2026-05-10')).toBe(true)
    expect(instancias).toHaveLength(1)
    expect(instancias[0].titulo).toBe('Dívida vence hoje')

    // 2ª execução no mesmo dia com mesma parcela -> deduplica
    expect(await verificarENotificarVencimentosHoje('emp-1', [item1], '2026-05-10')).toBe(false)
    expect(instancias).toHaveLength(1)

    // Nova parcela adicionada no mesmo dia -> notifica apenas a nova
    const item2 = { ...item1, parcelaId: 'p2', clienteId: 'c2', clienteNome: 'Bruno Dias' }
    expect(await verificarENotificarVencimentosHoje('emp-1', [item1, item2], '2026-05-10')).toBe(
      true,
    )
    expect(instancias).toHaveLength(2)

    // Dia seguinte -> reinicia deduplicação
    expect(await verificarENotificarVencimentosHoje('emp-1', [item1], '2026-05-11')).toBe(true)
    expect(instancias).toHaveLength(3)
  })

  it('não dispara notificação quando pausada pelo usuário', async () => {
    const ctor = vi.fn()
    class FakeNotification {
      static permission: NotificationPermission = 'granted'
      constructor(titulo: string) {
        ctor(titulo)
      }
    }
    Object.defineProperty(window, 'Notification', {
      value: FakeNotification,
      configurable: true,
      writable: true,
    })

    definirNotificacoesHabilitadas(false)
    const enviada = await verificarENotificarVencimentosHoje(
      'emp-1',
      [
        {
          parcelaId: 'p1',
          dividaId: 'd1',
          clienteId: 'c1',
          clienteNome: 'Ana Lima',
          recorrente: false,
          numeroParcela: 1,
          valor: 100,
          vencimento: '2026-05-10',
        },
      ],
      '2026-05-10',
    )

    expect(enviada).toBe(false)
    expect(ctor).not.toHaveBeenCalled()
  })
})
