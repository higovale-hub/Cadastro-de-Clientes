import { describe, it, expect } from 'vitest'
import type { Cliente, Divida, Pagamento, Parcela } from '../src/db/types'
import {
  calcularPrevisaoRecebimentos,
  calcularRankingClientes,
  calcularRecebimentosRealizados,
  calcularReceitaRecorrente,
  calcularRelatorioInadimplencia,
  classificarFaixaAtraso,
  montarExtratoCliente,
  obterAtalhoPeriodoCaixa,
  obterPeriodoPrevisao,
  type BaseDadosRelatorios,
} from '../src/domain/relatorios'

const EMP = 'emp-1'
const HOJE = '2026-05-20'

function criarCliente(id: string, nome: string, telefone = '11999990000'): Cliente {
  return {
    id,
    empresaId: EMP,
    nomeCompleto: nome,
    nomeBusca: nome.toLowerCase(),
    telefone,
    criadoEm: '2026-01-01T10:00:00.000Z',
    atualizadoEm: '2026-01-01T10:00:00.000Z',
    syncStatus: 'sincronizado',
  }
}

function criarDivida(parcial: Partial<Divida> & { id: string; clienteId: string }): Divida {
  return {
    empresaId: EMP,
    descricao: 'Compra',
    valorTotal: 100,
    numeroParcelas: 1,
    diaVencimento: 10,
    primeiraData: '2026-05-10',
    status: 'ativa',
    criadoEm: '2026-01-10T10:00:00.000Z',
    atualizadoEm: '2026-01-10T10:00:00.000Z',
    syncStatus: 'sincronizado',
    ...parcial,
  }
}

function criarParcela(
  parcial: Partial<Parcela> & {
    id: string
    dividaId: string
    clienteId: string
    vencimento: string
    valor: number
  },
): Parcela {
  return {
    empresaId: EMP,
    numero: 1,
    status: 'aberta',
    atualizadoEm: '2026-01-10T10:00:00.000Z',
    syncStatus: 'sincronizado',
    ...parcial,
  }
}

function criarPagamento(
  parcial: Partial<Pagamento> & {
    id: string
    parcelaId: string
    dividaId: string
    clienteId: string
    valorPago: number
    dataPagamento: string
  },
): Pagamento {
  return {
    empresaId: EMP,
    syncStatus: 'sincronizado',
    ...parcial,
  }
}

describe('relatorios — Inadimplência por Faixa de Atraso (Aging)', () => {
  it('classifica corretamente as fronteiras das faixas 1-15, 16-30, 31-60 e 60+', () => {
    expect(classificarFaixaAtraso(1)).toBe('1-15')
    expect(classificarFaixaAtraso(15)).toBe('1-15')
    expect(classificarFaixaAtraso(16)).toBe('16-30')
    expect(classificarFaixaAtraso(30)).toBe('16-30')
    expect(classificarFaixaAtraso(31)).toBe('31-60')
    expect(classificarFaixaAtraso(60)).toBe('31-60')
    expect(classificarFaixaAtraso(61)).toBe('60+')
  })

  it('agrupa parcelas vencidas por faixa, calcula taxa de inadimplência e preserva ultimoLembreteEm', () => {
    const base: BaseDadosRelatorios = {
      clientes: [criarCliente('c1', 'Ana Silva'), criarCliente('c2', 'Bruno Souza')],
      dividas: [
        criarDivida({ id: 'd1', clienteId: 'c1', descricao: 'Loja' }),
        criarDivida({ id: 'd2', clienteId: 'c2', descricao: 'Plano', recorrente: true }),
      ],
      parcelas: [
        // 10 dias atrasada (1-15)
        criarParcela({
          id: 'p1',
          dividaId: 'd1',
          clienteId: 'c1',
          vencimento: '2026-05-10',
          valor: 100,
          ultimoLembreteEm: '2026-05-15T14:00:00.000Z',
        }),
        // 20 dias atrasada (16-30)
        criarParcela({
          id: 'p2',
          dividaId: 'd1',
          clienteId: 'c1',
          numero: 2,
          vencimento: '2026-04-30',
          valor: 200,
        }),
        // 45 dias atrasada (31-60)
        criarParcela({
          id: 'p3',
          dividaId: 'd2',
          clienteId: 'c2',
          vencimento: '2026-04-05',
          valor: 150,
        }),
        // 70 dias atrasada (60+)
        criarParcela({
          id: 'p4',
          dividaId: 'd2',
          clienteId: 'c2',
          numero: 2,
          vencimento: '2026-03-11',
          valor: 50,
        }),
        // Aberta mas ainda não vencida (compõe carteira aberta, não inadimplência)
        criarParcela({
          id: 'p5',
          dividaId: 'd1',
          clienteId: 'c1',
          numero: 3,
          vencimento: '2026-06-10',
          valor: 500,
        }),
        // Paga (ignorada)
        criarParcela({
          id: 'p6',
          dividaId: 'd1',
          clienteId: 'c1',
          numero: 4,
          vencimento: '2026-02-10',
          valor: 300,
          status: 'paga',
        }),
      ],
      pagamentos: [],
    }

    const res = calcularRelatorioInadimplencia(base, HOJE)
    expect(res.totalVencido).toBe(500)
    expect(res.totalCarteiraAberta).toBe(1000)
    expect(res.taxaInadimplencia).toBe(50)
    expect(res.quantidadeParcelasVencidas).toBe(4)
    expect(res.quantidadeClientesInadimplentes).toBe(2)
    expect(res.itens[0].parcelaId).toBe('p4') // mais atrasada primeiro
    expect(res.itens.find((i) => i.parcelaId === 'p1')?.ultimoLembreteEm).toBe(
      '2026-05-15T14:00:00.000Z',
    )

    const porFaixa = Object.fromEntries(res.resumoPorFaixa.map((f) => [f.faixa, f]))
    expect(porFaixa['1-15'].valorTotal).toBe(100)
    expect(porFaixa['16-30'].valorTotal).toBe(200)
    expect(porFaixa['31-60'].valorTotal).toBe(150)
    expect(porFaixa['60+'].valorTotal).toBe(50)
  })
})

describe('relatorios — Previsão de Recebimentos (Contas a Receber)', () => {
  it('separa dívidas parceladas de mensalidades recorrentes e projeta ciclos futuros no horizonte de 90d', () => {
    const periodo = obterPeriodoPrevisao(90, HOJE)
    expect(periodo).toEqual({ inicioISO: '2026-05-20', fimISO: '2026-08-18' })

    const base: BaseDadosRelatorios = {
      clientes: [criarCliente('c1', 'Carlos'), criarCliente('c2', 'Diana')],
      dividas: [
        criarDivida({ id: 'd-parc', clienteId: 'c1', descricao: 'Notebook', recorrente: false }),
        criarDivida({
          id: 'd-rec',
          clienteId: 'c2',
          descricao: 'Mensalidade Academia',
          valorTotal: 120,
          diaVencimento: 25,
          recorrente: true,
          status: 'ativa',
        }),
      ],
      parcelas: [
        criarParcela({
          id: 'p1',
          dividaId: 'd-parc',
          clienteId: 'c1',
          numero: 1,
          vencimento: '2026-05-28',
          valor: 300,
        }),
        criarParcela({
          id: 'p2',
          dividaId: 'd-parc',
          clienteId: 'c1',
          numero: 2,
          vencimento: '2026-09-28', // fora do horizonte
          valor: 300,
        }),
        criarParcela({
          id: 'p-rec-1',
          dividaId: 'd-rec',
          clienteId: 'c2',
          numero: 1,
          vencimento: '2026-05-25',
          valor: 120,
        }),
      ],
      pagamentos: [],
    }

    const res = calcularPrevisaoRecebimentos(base, periodo.inicioISO, periodo.fimISO)
    expect(res.totalParcelado).toBe(300)
    // Maio (real) + Junho (projetada) + Julho (projetada) = 3 x 120 = 360
    expect(res.totalRecorrente).toBe(360)
    expect(res.totalPrevisto).toBe(660)
    expect(res.quantidadeParceladas).toBe(1)
    expect(res.quantidadeRecorrentes).toBe(3)
    expect(res.itens.filter((i) => i.projetada)).toHaveLength(2)
  })
})

describe('relatorios — Recebimentos Realizados (Caixa do Período)', () => {
  it('calcula atalhos de período e distingue baixas no prazo vs com atraso', () => {
    expect(obterAtalhoPeriodoCaixa('hoje', '2026-05-20')).toEqual({
      inicioISO: '2026-05-20',
      fimISO: '2026-05-20',
    })
    expect(obterAtalhoPeriodoCaixa('mes_atual', '2026-05-20')).toEqual({
      inicioISO: '2026-05-01',
      fimISO: '2026-05-31',
    })
    expect(obterAtalhoPeriodoCaixa('mes_anterior', '2026-05-20')).toEqual({
      inicioISO: '2026-04-01',
      fimISO: '2026-04-30',
    })

    const base: BaseDadosRelatorios = {
      clientes: [criarCliente('c1', 'Eva')],
      dividas: [criarDivida({ id: 'd1', clienteId: 'c1', descricao: 'Serviço' })],
      parcelas: [
        criarParcela({
          id: 'p1',
          dividaId: 'd1',
          clienteId: 'c1',
          numero: 1,
          vencimento: '2026-05-10',
          valor: 100,
          status: 'paga',
          pagoEm: '2026-05-09T15:00:00.000Z',
        }),
        criarParcela({
          id: 'p2',
          dividaId: 'd1',
          clienteId: 'c1',
          numero: 2,
          vencimento: '2026-05-10',
          valor: 200,
          status: 'paga',
          pagoEm: '2026-05-15T15:00:00.000Z',
        }),
      ],
      pagamentos: [
        criarPagamento({
          id: 'pg1',
          parcelaId: 'p1',
          dividaId: 'd1',
          clienteId: 'c1',
          valorPago: 100,
          dataPagamento: '2026-05-09T15:00:00.000Z',
        }),
        criarPagamento({
          id: 'pg2',
          parcelaId: 'p2',
          dividaId: 'd1',
          clienteId: 'c1',
          valorPago: 200,
          dataPagamento: '2026-05-15T15:00:00.000Z',
        }),
      ],
    }

    const res = calcularRecebimentosRealizados(base, '2026-05-01', '2026-05-31')
    expect(res.totalRecebido).toBe(300)
    expect(res.quantidadePagamentos).toBe(2)
    expect(res.ticketMedio).toBe(150)
    expect(res.totalNoPrazo).toBe(100)
    expect(res.totalComAtraso).toBe(200)
    expect(res.percentualNoPrazo).toBe(50)
    const atrasado = res.itens.find((i) => i.pagamentoId === 'pg2')
    expect(atrasado?.situacaoBaixa).toBe('com_atraso')
    expect(atrasado?.diasAtrasoNaBaixa).toBe(5)
  })
})

describe('relatorios — Extrato Individual do Cliente', () => {
  it('consolida totais conciliados (lançado = pago + aberto) e classifica situações das parcelas', () => {
    const cli = criarCliente('c1', 'Fernanda Lima')
    const extrato = montarExtratoCliente(
      cli,
      {
        dividas: [criarDivida({ id: 'd1', clienteId: 'c1', descricao: 'Curso' })],
        parcelas: [
          criarParcela({
            id: 'p1',
            dividaId: 'd1',
            clienteId: 'c1',
            numero: 1,
            vencimento: '2026-04-20',
            valor: 100,
            status: 'paga',
            pagoEm: '2026-04-19T12:00:00.000Z',
          }),
          criarParcela({
            id: 'p2',
            dividaId: 'd1',
            clienteId: 'c1',
            numero: 2,
            vencimento: '2026-05-10',
            valor: 100,
            status: 'aberta',
          }),
          criarParcela({
            id: 'p3',
            dividaId: 'd1',
            clienteId: 'c1',
            numero: 3,
            vencimento: '2026-05-20',
            valor: 100,
            status: 'aberta',
          }),
          criarParcela({
            id: 'p4',
            dividaId: 'd1',
            clienteId: 'c1',
            numero: 4,
            vencimento: '2026-06-20',
            valor: 100,
            status: 'aberta',
          }),
        ],
        pagamentos: [
          criarPagamento({
            id: 'pg1',
            parcelaId: 'p1',
            dividaId: 'd1',
            clienteId: 'c1',
            valorPago: 100,
            dataPagamento: '2026-04-19T12:00:00.000Z',
          }),
        ],
      },
      HOJE,
    )

    expect(extrato.totalLancado).toBe(400)
    expect(extrato.totalPago).toBe(100)
    expect(extrato.totalEmAberto).toBe(300)
    expect(extrato.totalVencido).toBe(100)
    expect(extrato.dividas[0].parcelas.map((p) => p.situacao)).toEqual([
      'paga',
      'vencida',
      'vence_hoje',
      'a_vencer',
    ])
    expect(extrato.pagamentos).toHaveLength(1)
  })
})

describe('relatorios — Receita Recorrente (MRR do Cliente)', () => {
  it('calcula MRR ativo, contratos ativos, encerrados no mês e adimplência mensal', () => {
    const base: BaseDadosRelatorios = {
      clientes: [
        criarCliente('c1', 'Gabriel'),
        criarCliente('c2', 'Helena'),
        criarCliente('c3', 'Igor'),
      ],
      dividas: [
        criarDivida({
          id: 'r1',
          clienteId: 'c1',
          descricao: 'Plano Ouro',
          valorTotal: 200,
          recorrente: true,
          status: 'ativa',
        }),
        criarDivida({
          id: 'r2',
          clienteId: 'c2',
          descricao: 'Plano Prata',
          valorTotal: 100,
          recorrente: true,
          status: 'ativa',
        }),
        criarDivida({
          id: 'r3',
          clienteId: 'c3',
          descricao: 'Plano Cancelado',
          valorTotal: 150,
          recorrente: true,
          status: 'quitada',
          atualizadoEm: '2026-05-08T14:00:00.000Z',
        }),
        // Dívida parcelada comum deve ser ignorada
        criarDivida({ id: 'p-comum', clienteId: 'c1', valorTotal: 500, recorrente: false }),
      ],
      parcelas: [
        criarParcela({
          id: 'pr1',
          dividaId: 'r1',
          clienteId: 'c1',
          vencimento: '2026-05-28', // em dia
          valor: 200,
        }),
        criarParcela({
          id: 'pr2',
          dividaId: 'r2',
          clienteId: 'c2',
          vencimento: '2026-05-05', // atrasada
          valor: 100,
        }),
      ],
      pagamentos: [],
    }

    const res = calcularReceitaRecorrente(base, HOJE)
    expect(res.mrrAtivo).toBe(300)
    expect(res.contratosAtivos).toBe(2)
    expect(res.contratosEmDia).toBe(1)
    expect(res.contratosAtrasados).toBe(1)
    expect(res.encerradosNoMes).toBe(1)
    expect(res.adimplenciaMensal).toBe(50)
    expect(res.valorInadimplenteRecorrente).toBe(100)
  })
})

describe('relatorios — Ranking de Clientes (Bons Pagadores vs. Risco)', () => {
  it('classifica clientes corretamente e suporta filtro e ordenação dinâmica', () => {
    const base: BaseDadosRelatorios = {
      clientes: [
        criarCliente('c-bom', 'Aline Boa Pagadora'),
        criarCliente('c-atencao', 'Bruno Atencao'),
        criarCliente('c-risco', 'Carlos Risco'),
      ],
      dividas: [
        criarDivida({ id: 'd1', clienteId: 'c-bom' }),
        criarDivida({ id: 'd2', clienteId: 'c-atencao' }),
        criarDivida({ id: 'd3', clienteId: 'c-risco' }),
      ],
      parcelas: [
        // Aline: 2 pagas no prazo (100%)
        criarParcela({
          id: 'p1',
          dividaId: 'd1',
          clienteId: 'c-bom',
          vencimento: '2026-04-10',
          valor: 500,
          status: 'paga',
          pagoEm: '2026-04-09T12:00:00.000Z',
        }),
        criarParcela({
          id: 'p2',
          dividaId: 'd1',
          clienteId: 'c-bom',
          numero: 2,
          vencimento: '2026-05-10',
          valor: 500,
          status: 'paga',
          pagoEm: '2026-05-10T12:00:00.000Z',
        }),
        // Bruno: 1 paga no prazo + 1 atrasada há 5 dias (50%, <= 15d -> atenção)
        criarParcela({
          id: 'p3',
          dividaId: 'd2',
          clienteId: 'c-atencao',
          vencimento: '2026-04-10',
          valor: 300,
          status: 'paga',
          pagoEm: '2026-04-10T12:00:00.000Z',
        }),
        criarParcela({
          id: 'p4',
          dividaId: 'd2',
          clienteId: 'c-atencao',
          numero: 2,
          vencimento: '2026-05-15',
          valor: 300,
          status: 'aberta',
        }),
        // Carlos: 1 atrasada há 30 dias (0% -> risco)
        criarParcela({
          id: 'p5',
          dividaId: 'd3',
          clienteId: 'c-risco',
          vencimento: '2026-04-20',
          valor: 800,
          status: 'aberta',
        }),
      ],
      pagamentos: [],
    }

    const todos = calcularRankingClientes(base, HOJE)
    expect(todos.qtdBonsPagadores).toBe(1)
    expect(todos.qtdAtencao).toBe(1)
    expect(todos.qtdRisco).toBe(1)
    expect(todos.itens[0].clienteId).toBe('c-bom') // maior volume pago (1000)

    const porVencido = calcularRankingClientes(base, HOJE, { ordenacao: 'valor_vencido' })
    expect(porVencido.itens[0].clienteId).toBe('c-risco')

    const soRisco = calcularRankingClientes(base, HOJE, { filtroClassificacao: 'risco' })
    expect(soRisco.itens).toHaveLength(1)
    expect(soRisco.itens[0].clienteId).toBe('c-risco')
  })
})
