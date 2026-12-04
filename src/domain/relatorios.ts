// Motor puro de cálculos para a Central de Relatórios.
// Sem dependências de React, Dexie ou AWS — 100% determinístico e testável.
// Todos os somatórios monetários operam em centavos inteiros para evitar erro de ponto flutuante.

import type { Cliente, Divida, Pagamento, Parcela } from '../db/types'
import {
  addDays,
  addMonths,
  daysInMonth,
  diffDaysISO,
  isoTimestampToDate,
  parseISODate,
  todayISO,
  toISODate,
} from './dates'
import { centavosToReais, reaisToCentavos } from './money'
import { gerarProximaParcelaRecorrente, parcelaVencida } from './parcelas'

export interface BaseDadosRelatorios {
  clientes: Cliente[]
  dividas: Divida[]
  parcelas: Parcela[]
  pagamentos: Pagamento[]
}

function arredondarPercentual(valor: number): number {
  return Math.round(valor * 10) / 10
}

function obterDescricaoDivida(divida?: Divida): string {
  if (!divida) return 'Dívida'
  if (divida.descricao?.trim()) return divida.descricao.trim()
  return divida.recorrente ? 'Mensalidade recorrente' : 'Dívida'
}

function mapearPorId<T extends { id: string }>(lista: T[]): Map<string, T> {
  return new Map(lista.map((item) => [item.id, item]))
}

// ============================================================================
// 1. Inadimplência por Faixa de Atraso (Aging)
// ============================================================================

export type FaixaAtrasoId = '1-15' | '16-30' | '31-60' | '60+'

export interface ResumoFaixaAtraso {
  faixa: FaixaAtrasoId
  rotulo: string
  quantidadeParcelas: number
  quantidadeClientes: number
  valorTotal: number
  percentualDoVencido: number
}

export interface ItemInadimplencia {
  parcelaId: string
  dividaId: string
  clienteId: string
  clienteNome: string
  clienteTelefone: string
  dividaDescricao: string
  recorrente: boolean
  numeroParcela: number
  vencimento: string // YYYY-MM-DD
  diasAtraso: number
  faixa: FaixaAtrasoId
  valor: number
  ultimoLembreteEm?: string
}

export interface RelatorioInadimplenciaResult {
  hojeISO: string
  totalVencido: number
  totalCarteiraAberta: number
  taxaInadimplencia: number // 0..100
  quantidadeParcelasVencidas: number
  quantidadeClientesInadimplentes: number
  atrasoMedioDias: number
  resumoPorFaixa: ResumoFaixaAtraso[]
  itens: ItemInadimplencia[]
}

export const FAIXAS_ATRASO: Array<{ id: FaixaAtrasoId; rotulo: string }> = [
  { id: '1-15', rotulo: '1–15 dias' },
  { id: '16-30', rotulo: '16–30 dias' },
  { id: '31-60', rotulo: '31–60 dias' },
  { id: '60+', rotulo: '+60 dias' },
]

export function classificarFaixaAtraso(diasAtraso: number): FaixaAtrasoId {
  if (diasAtraso <= 15) return '1-15'
  if (diasAtraso <= 30) return '16-30'
  if (diasAtraso <= 60) return '31-60'
  return '60+'
}

export function calcularRelatorioInadimplencia(
  base: BaseDadosRelatorios,
  hojeISO: string = todayISO(),
): RelatorioInadimplenciaResult {
  const clientesPorId = mapearPorId(base.clientes)
  const dividasPorId = mapearPorId(base.dividas)

  let totalCarteiraAbertaCentavos = 0
  let totalVencidoCentavos = 0
  let somaDiasAtraso = 0

  const clientesInadimplentes = new Set<string>()
  const clientesPorFaixa: Record<FaixaAtrasoId, Set<string>> = {
    '1-15': new Set(),
    '16-30': new Set(),
    '31-60': new Set(),
    '60+': new Set(),
  }
  const valorPorFaixaCentavos: Record<FaixaAtrasoId, number> = {
    '1-15': 0,
    '16-30': 0,
    '31-60': 0,
    '60+': 0,
  }
  const qtdPorFaixa: Record<FaixaAtrasoId, number> = {
    '1-15': 0,
    '16-30': 0,
    '31-60': 0,
    '60+': 0,
  }

  const itens: ItemInadimplencia[] = []

  for (const parcela of base.parcelas) {
    if (parcela.status !== 'aberta') continue
    const valorCentavos = reaisToCentavos(parcela.valor)
    totalCarteiraAbertaCentavos += valorCentavos

    if (!parcelaVencida(parcela, hojeISO)) continue

    const diasAtraso = Math.max(1, diffDaysISO(parcela.vencimento, hojeISO))
    const faixa = classificarFaixaAtraso(diasAtraso)
    const cliente = clientesPorId.get(parcela.clienteId)
    const divida = dividasPorId.get(parcela.dividaId)

    totalVencidoCentavos += valorCentavos
    somaDiasAtraso += diasAtraso
    clientesInadimplentes.add(parcela.clienteId)
    clientesPorFaixa[faixa].add(parcela.clienteId)
    valorPorFaixaCentavos[faixa] += valorCentavos
    qtdPorFaixa[faixa] += 1

    itens.push({
      parcelaId: parcela.id,
      dividaId: parcela.dividaId,
      clienteId: parcela.clienteId,
      clienteNome: cliente?.nomeCompleto ?? 'Cliente não identificado',
      clienteTelefone: cliente?.telefone ?? '',
      dividaDescricao: obterDescricaoDivida(divida),
      recorrente: Boolean(divida?.recorrente),
      numeroParcela: parcela.numero,
      vencimento: parcela.vencimento,
      diasAtraso,
      faixa,
      valor: centavosToReais(valorCentavos),
      ultimoLembreteEm: parcela.ultimoLembreteEm,
    })
  }

  itens.sort((a, b) => {
    if (b.diasAtraso !== a.diasAtraso) return b.diasAtraso - a.diasAtraso
    return reaisToCentavos(b.valor) - reaisToCentavos(a.valor)
  })

  const resumoPorFaixa: ResumoFaixaAtraso[] = FAIXAS_ATRASO.map(({ id, rotulo }) => {
    const valCent = valorPorFaixaCentavos[id]
    return {
      faixa: id,
      rotulo,
      quantidadeParcelas: qtdPorFaixa[id],
      quantidadeClientes: clientesPorFaixa[id].size,
      valorTotal: centavosToReais(valCent),
      percentualDoVencido:
        totalVencidoCentavos > 0 ? arredondarPercentual((valCent / totalVencidoCentavos) * 100) : 0,
    }
  })

  return {
    hojeISO,
    totalVencido: centavosToReais(totalVencidoCentavos),
    totalCarteiraAberta: centavosToReais(totalCarteiraAbertaCentavos),
    taxaInadimplencia:
      totalCarteiraAbertaCentavos > 0
        ? arredondarPercentual((totalVencidoCentavos / totalCarteiraAbertaCentavos) * 100)
        : 0,
    quantidadeParcelasVencidas: itens.length,
    quantidadeClientesInadimplentes: clientesInadimplentes.size,
    atrasoMedioDias: itens.length > 0 ? Math.round(somaDiasAtraso / itens.length) : 0,
    resumoPorFaixa,
    itens,
  }
}

// ============================================================================
// 2. Previsão de Recebimentos (Contas a Receber)
// ============================================================================

export type HorizontePrevisao = 7 | 15 | 30 | 90

export interface ItemPrevisaoRecebimento {
  id: string
  parcelaId?: string
  dividaId: string
  clienteId: string
  clienteNome: string
  dividaDescricao: string
  recorrente: boolean
  projetada: boolean // true para ciclos futuros estimados de mensalidade recorrente
  numeroParcela: number
  vencimento: string // YYYY-MM-DD
  valor: number
}

export interface ResumoPrevisaoDia {
  data: string // YYYY-MM-DD
  valorTotal: number
  valorParcelado: number
  valorRecorrente: number
  quantidade: number
}

export interface RelatorioPrevisaoResult {
  inicioISO: string
  fimISO: string
  totalPrevisto: number
  totalParcelado: number
  totalRecorrente: number
  quantidadeParcelas: number
  quantidadeParceladas: number
  quantidadeRecorrentes: number
  quantidadeClientes: number
  porDia: ResumoPrevisaoDia[]
  itens: ItemPrevisaoRecebimento[]
}

export function obterPeriodoPrevisao(
  dias: HorizontePrevisao,
  hojeISO: string = todayISO(),
): { inicioISO: string; fimISO: string } {
  return {
    inicioISO: hojeISO,
    fimISO: addDays(hojeISO, dias),
  }
}

export function calcularPrevisaoRecebimentos(
  base: BaseDadosRelatorios,
  inicioISO: string,
  fimISO: string,
): RelatorioPrevisaoResult {
  const clientesPorId = mapearPorId(base.clientes)
  const dividasPorId = mapearPorId(base.dividas)

  const itens: ItemPrevisaoRecebimento[] = []
  const datasExistentesPorDivida = new Map<string, Set<string>>()
  const ultimaParcelaAbertaRecorrente = new Map<string, Parcela>()

  for (const parcela of base.parcelas) {
    if (parcela.status !== 'aberta') continue

    const datasDivida = datasExistentesPorDivida.get(parcela.dividaId) ?? new Set<string>()
    datasDivida.add(parcela.vencimento)
    datasExistentesPorDivida.set(parcela.dividaId, datasDivida)

    const divida = dividasPorId.get(parcela.dividaId)
    const recorrente = Boolean(divida?.recorrente)

    if (recorrente && divida?.status === 'ativa') {
      const atual = ultimaParcelaAbertaRecorrente.get(parcela.dividaId)
      if (!atual || parcela.vencimento > atual.vencimento) {
        ultimaParcelaAbertaRecorrente.set(parcela.dividaId, parcela)
      }
    }

    if (parcela.vencimento < inicioISO || parcela.vencimento > fimISO) continue

    const cliente = clientesPorId.get(parcela.clienteId)
    itens.push({
      id: parcela.id,
      parcelaId: parcela.id,
      dividaId: parcela.dividaId,
      clienteId: parcela.clienteId,
      clienteNome: cliente?.nomeCompleto ?? 'Cliente não identificado',
      dividaDescricao: obterDescricaoDivida(divida),
      recorrente,
      projetada: false,
      numeroParcela: parcela.numero,
      vencimento: parcela.vencimento,
      valor: centavosToReais(reaisToCentavos(parcela.valor)),
    })
  }

  // Projeta ciclos mensais futuros de mensalidades recorrentes ativas dentro da janela [inicioISO, fimISO].
  for (const [dividaId, ultimaAberta] of ultimaParcelaAbertaRecorrente.entries()) {
    const divida = dividasPorId.get(dividaId)
    if (!divida || !divida.recorrente || divida.status !== 'ativa') continue

    const cliente = clientesPorId.get(divida.clienteId)
    const datasExistentes = datasExistentesPorDivida.get(dividaId) ?? new Set<string>()

    let vencimentoRef = ultimaAberta.vencimento
    let numeroRef = ultimaAberta.numero
    let iteracoes = 0

    // Limite de segurança de 36 meses para evitar loop em datas extremas.
    while (iteracoes < 36) {
      iteracoes++
      const prox = gerarProximaParcelaRecorrente({
        valorMensalidade: divida.valorTotal,
        diaVencimento: divida.diaVencimento,
        vencimentoAnterior: vencimentoRef,
        numeroAnterior: numeroRef,
      })
      vencimentoRef = prox.vencimento
      numeroRef = prox.numero

      if (prox.vencimento > fimISO) break
      if (prox.vencimento >= inicioISO && !datasExistentes.has(prox.vencimento)) {
        itens.push({
          id: `proj-${divida.id}-${prox.numero}`,
          dividaId: divida.id,
          clienteId: divida.clienteId,
          clienteNome: cliente?.nomeCompleto ?? 'Cliente não identificado',
          dividaDescricao: obterDescricaoDivida(divida),
          recorrente: true,
          projetada: true,
          numeroParcela: prox.numero,
          vencimento: prox.vencimento,
          valor: prox.valor,
        })
      }
    }
  }

  itens.sort((a, b) => {
    const cmpData = a.vencimento.localeCompare(b.vencimento)
    if (cmpData !== 0) return cmpData
    return a.clienteNome.localeCompare(b.clienteNome, 'pt-BR')
  })

  let totalParceladoCentavos = 0
  let totalRecorrenteCentavos = 0
  let quantidadeParceladas = 0
  let quantidadeRecorrentes = 0
  const clientes = new Set<string>()
  const porDiaMap = new Map<
    string,
    { parcelado: number; recorrente: number; quantidade: number }
  >()

  for (const item of itens) {
    const valCent = reaisToCentavos(item.valor)
    clientes.add(item.clienteId)
    const dia = porDiaMap.get(item.vencimento) ?? { parcelado: 0, recorrente: 0, quantidade: 0 }
    dia.quantidade += 1
    if (item.recorrente) {
      totalRecorrenteCentavos += valCent
      quantidadeRecorrentes += 1
      dia.recorrente += valCent
    } else {
      totalParceladoCentavos += valCent
      quantidadeParceladas += 1
      dia.parcelado += valCent
    }
    porDiaMap.set(item.vencimento, dia)
  }

  const porDia: ResumoPrevisaoDia[] = Array.from(porDiaMap.entries())
    .sort(([dA], [dB]) => dA.localeCompare(dB))
    .map(([data, acc]) => ({
      data,
      valorTotal: centavosToReais(acc.parcelado + acc.recorrente),
      valorParcelado: centavosToReais(acc.parcelado),
      valorRecorrente: centavosToReais(acc.recorrente),
      quantidade: acc.quantidade,
    }))

  return {
    inicioISO,
    fimISO,
    totalPrevisto: centavosToReais(totalParceladoCentavos + totalRecorrenteCentavos),
    totalParcelado: centavosToReais(totalParceladoCentavos),
    totalRecorrente: centavosToReais(totalRecorrenteCentavos),
    quantidadeParcelas: itens.length,
    quantidadeParceladas,
    quantidadeRecorrentes,
    quantidadeClientes: clientes.size,
    porDia,
    itens,
  }
}

// ============================================================================
// 3. Recebimentos Realizados (Caixa do Período)
// ============================================================================

export type AtalhoPeriodoCaixa = 'hoje' | 'mes_atual' | 'mes_anterior' | 'ultimos_30_dias'

export type SituacaoBaixaPagamento = 'no_prazo' | 'com_atraso' | 'sem_referencia'

export interface ItemRecebimentoRealizado {
  pagamentoId: string
  parcelaId: string
  dividaId: string
  clienteId: string
  clienteNome: string
  dividaDescricao: string
  recorrente: boolean
  numeroParcela?: number
  dataPagamento: string // ISO
  dataPagamentoDia: string // YYYY-MM-DD
  vencimentoOriginal?: string // YYYY-MM-DD
  situacaoBaixa: SituacaoBaixaPagamento
  diasAtrasoNaBaixa: number
  valorPago: number
}

export interface RelatorioCaixaResult {
  inicioISO: string
  fimISO: string
  totalRecebido: number
  quantidadePagamentos: number
  ticketMedio: number
  totalNoPrazo: number
  quantidadeNoPrazo: number
  totalComAtraso: number
  quantidadeComAtraso: number
  percentualNoPrazo: number
  itens: ItemRecebimentoRealizado[]
}

export function obterAtalhoPeriodoCaixa(
  atalho: AtalhoPeriodoCaixa,
  hojeISO: string = todayISO(),
): { inicioISO: string; fimISO: string } {
  const { year, month1 } = parseISODate(hojeISO)
  if (atalho === 'hoje') {
    return { inicioISO: hojeISO, fimISO: hojeISO }
  }
  if (atalho === 'mes_atual') {
    return {
      inicioISO: toISODate(year, month1, 1),
      fimISO: toISODate(year, month1, daysInMonth(year, month1)),
    }
  }
  if (atalho === 'mes_anterior') {
    const ant = addMonths(year, month1, -1)
    return {
      inicioISO: toISODate(ant.year, ant.month1, 1),
      fimISO: toISODate(ant.year, ant.month1, daysInMonth(ant.year, ant.month1)),
    }
  }
  return {
    inicioISO: addDays(hojeISO, -29),
    fimISO: hojeISO,
  }
}

export function calcularRecebimentosRealizados(
  base: BaseDadosRelatorios,
  inicioISO: string,
  fimISO: string,
): RelatorioCaixaResult {
  const clientesPorId = mapearPorId(base.clientes)
  const dividasPorId = mapearPorId(base.dividas)
  const parcelasPorId = mapearPorId(base.parcelas)

  let totalRecebidoCentavos = 0
  let totalNoPrazoCentavos = 0
  let totalComAtrasoCentavos = 0
  let quantidadeNoPrazo = 0
  let quantidadeComAtraso = 0

  const itens: ItemRecebimentoRealizado[] = []

  for (const pag of base.pagamentos) {
    const dataDia = isoTimestampToDate(pag.dataPagamento)
    if (dataDia < inicioISO || dataDia > fimISO) continue

    const cliente = clientesPorId.get(pag.clienteId)
    const divida = dividasPorId.get(pag.dividaId)
    const parcela = parcelasPorId.get(pag.parcelaId)
    const valorCentavos = reaisToCentavos(pag.valorPago)

    let situacaoBaixa: SituacaoBaixaPagamento = 'sem_referencia'
    let diasAtrasoNaBaixa = 0

    if (parcela?.vencimento) {
      const diff = diffDaysISO(parcela.vencimento, dataDia)
      if (diff <= 0) {
        situacaoBaixa = 'no_prazo'
        quantidadeNoPrazo += 1
        totalNoPrazoCentavos += valorCentavos
      } else {
        situacaoBaixa = 'com_atraso'
        diasAtrasoNaBaixa = diff
        quantidadeComAtraso += 1
        totalComAtrasoCentavos += valorCentavos
      }
    }

    totalRecebidoCentavos += valorCentavos
    itens.push({
      pagamentoId: pag.id,
      parcelaId: pag.parcelaId,
      dividaId: pag.dividaId,
      clienteId: pag.clienteId,
      clienteNome: cliente?.nomeCompleto ?? 'Cliente não identificado',
      dividaDescricao: obterDescricaoDivida(divida),
      recorrente: Boolean(divida?.recorrente),
      numeroParcela: parcela?.numero,
      dataPagamento: pag.dataPagamento,
      dataPagamentoDia: dataDia,
      vencimentoOriginal: parcela?.vencimento,
      situacaoBaixa,
      diasAtrasoNaBaixa,
      valorPago: centavosToReais(valorCentavos),
    })
  }

  itens.sort((a, b) => b.dataPagamento.localeCompare(a.dataPagamento))

  const avaliados = quantidadeNoPrazo + quantidadeComAtraso
  return {
    inicioISO,
    fimISO,
    totalRecebido: centavosToReais(totalRecebidoCentavos),
    quantidadePagamentos: itens.length,
    ticketMedio:
      itens.length > 0 ? centavosToReais(Math.round(totalRecebidoCentavos / itens.length)) : 0,
    totalNoPrazo: centavosToReais(totalNoPrazoCentavos),
    quantidadeNoPrazo,
    totalComAtraso: centavosToReais(totalComAtrasoCentavos),
    quantidadeComAtraso,
    percentualNoPrazo:
      avaliados > 0 ? arredondarPercentual((quantidadeNoPrazo / avaliados) * 100) : 0,
    itens,
  }
}

// ============================================================================
// 4. Extrato Individual do Cliente
// ============================================================================

export type SituacaoParcelaExtrato = 'paga' | 'vencida' | 'vence_hoje' | 'a_vencer'

export interface ParcelaExtratoCliente {
  id: string
  numero: number
  valor: number
  vencimento: string
  status: Parcela['status']
  situacao: SituacaoParcelaExtrato
  diasAtraso: number
  pagoEm?: string
  ultimoLembreteEm?: string
}

export interface DividaExtratoCliente {
  divida: Divida
  descricao: string
  recorrente: boolean
  totalLancado: number
  totalPago: number
  totalEmAberto: number
  parcelas: ParcelaExtratoCliente[]
}

export interface PagamentoExtratoCliente {
  id: string
  dividaDescricao: string
  numeroParcela?: number
  dataPagamento: string
  dataPagamentoDia: string
  valorPago: number
}

export interface ExtratoIndividualClienteResult {
  cliente: Cliente
  hojeISO: string
  totalLancado: number
  totalPago: number
  totalEmAberto: number
  totalVencido: number
  quantidadeDividasAtivas: number
  quantidadeDividasQuitadas: number
  quantidadeParcelasPagas: number
  quantidadeParcelasAbertas: number
  quantidadeParcelasVencidas: number
  dividas: DividaExtratoCliente[]
  pagamentos: PagamentoExtratoCliente[]
}

export function montarExtratoCliente(
  cliente: Cliente,
  base: Pick<BaseDadosRelatorios, 'dividas' | 'parcelas' | 'pagamentos'>,
  hojeISO: string = todayISO(),
): ExtratoIndividualClienteResult {
  const dividasCliente = base.dividas
    .filter((d) => d.clienteId === cliente.id)
    .slice()
    .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))
  const dividasPorId = mapearPorId(dividasCliente)

  const parcelasCliente = base.parcelas.filter((p) => p.clienteId === cliente.id)
  const parcelasPorId = mapearPorId(parcelasCliente)
  const parcelasPorDivida = new Map<string, Parcela[]>()
  for (const p of parcelasCliente) {
    const arr = parcelasPorDivida.get(p.dividaId) ?? []
    arr.push(p)
    parcelasPorDivida.set(p.dividaId, arr)
  }

  let totalLancadoCentavos = 0
  let totalPagoCentavos = 0
  let totalEmAbertoCentavos = 0
  let totalVencidoCentavos = 0
  let quantidadeDividasAtivas = 0
  let quantidadeDividasQuitadas = 0
  let quantidadeParcelasPagas = 0
  let quantidadeParcelasAbertas = 0
  let quantidadeParcelasVencidas = 0

  const dividasDetalhadas: DividaExtratoCliente[] = dividasCliente.map((divida) => {
    if (divida.status === 'quitada') quantidadeDividasQuitadas += 1
    else quantidadeDividasAtivas += 1

    const ps = (parcelasPorDivida.get(divida.id) ?? []).slice().sort((a, b) => a.numero - b.numero)
    let divLancadoCent = 0
    let divPagoCent = 0
    let divAbertoCent = 0

    const parcelasExtrato: ParcelaExtratoCliente[] = ps.map((p) => {
      const valCent = reaisToCentavos(p.valor)
      divLancadoCent += valCent
      totalLancadoCentavos += valCent

      let situacao: SituacaoParcelaExtrato
      let diasAtraso = 0

      if (p.status === 'paga') {
        situacao = 'paga'
        divPagoCent += valCent
        totalPagoCentavos += valCent
        quantidadeParcelasPagas += 1
      } else {
        divAbertoCent += valCent
        totalEmAbertoCentavos += valCent
        quantidadeParcelasAbertas += 1
        if (p.vencimento < hojeISO) {
          situacao = 'vencida'
          diasAtraso = Math.max(1, diffDaysISO(p.vencimento, hojeISO))
          totalVencidoCentavos += valCent
          quantidadeParcelasVencidas += 1
        } else if (p.vencimento === hojeISO) {
          situacao = 'vence_hoje'
        } else {
          situacao = 'a_vencer'
        }
      }

      return {
        id: p.id,
        numero: p.numero,
        valor: centavosToReais(valCent),
        vencimento: p.vencimento,
        status: p.status,
        situacao,
        diasAtraso,
        pagoEm: p.pagoEm,
        ultimoLembreteEm: p.ultimoLembreteEm,
      }
    })

    return {
      divida,
      descricao: obterDescricaoDivida(divida),
      recorrente: Boolean(divida.recorrente),
      totalLancado: centavosToReais(divLancadoCent),
      totalPago: centavosToReais(divPagoCent),
      totalEmAberto: centavosToReais(divAbertoCent),
      parcelas: parcelasExtrato,
    }
  })

  const pagamentos: PagamentoExtratoCliente[] = base.pagamentos
    .filter((pag) => pag.clienteId === cliente.id)
    .slice()
    .sort((a, b) => b.dataPagamento.localeCompare(a.dataPagamento))
    .map((pag) => {
      const div = dividasPorId.get(pag.dividaId)
      const parc = parcelasPorId.get(pag.parcelaId)
      return {
        id: pag.id,
        dividaDescricao: obterDescricaoDivida(div),
        numeroParcela: parc?.numero,
        dataPagamento: pag.dataPagamento,
        dataPagamentoDia: isoTimestampToDate(pag.dataPagamento),
        valorPago: centavosToReais(reaisToCentavos(pag.valorPago)),
      }
    })

  return {
    cliente,
    hojeISO,
    totalLancado: centavosToReais(totalLancadoCentavos),
    totalPago: centavosToReais(totalPagoCentavos),
    totalEmAberto: centavosToReais(totalEmAbertoCentavos),
    totalVencido: centavosToReais(totalVencidoCentavos),
    quantidadeDividasAtivas,
    quantidadeDividasQuitadas,
    quantidadeParcelasPagas,
    quantidadeParcelasAbertas,
    quantidadeParcelasVencidas,
    dividas: dividasDetalhadas,
    pagamentos,
  }
}

// ============================================================================
// 5. Receita Recorrente (MRR do Cliente)
// ============================================================================

export type SituacaoContratoRecorrente = 'em_dia' | 'atrasado' | 'encerrado'

export interface ItemContratoRecorrente {
  dividaId: string
  clienteId: string
  clienteNome: string
  descricao: string
  valorMensal: number
  diaVencimento: number
  status: Divida['status']
  situacaoPagamento: SituacaoContratoRecorrente
  proximoVencimento: string | null
  parcelasPagas: number
  totalRecebidoContrato: number
  encerradoEm?: string
}

export interface RelatorioRecorrenciaResult {
  mesReferencia: string // YYYY-MM
  mrrAtivo: number
  ticketMedioMensal: number
  contratosAtivos: number
  contratosEmDia: number
  contratosAtrasados: number
  encerradosNoMes: number
  adimplenciaMensal: number // 0..100
  valorInadimplenteRecorrente: number
  contratos: ItemContratoRecorrente[]
}

export function calcularReceitaRecorrente(
  base: BaseDadosRelatorios,
  hojeISO: string = todayISO(),
): RelatorioRecorrenciaResult {
  const mesReferencia = hojeISO.slice(0, 7)
  const clientesPorId = mapearPorId(base.clientes)
  const parcelasPorDivida = new Map<string, Parcela[]>()
  for (const p of base.parcelas) {
    const arr = parcelasPorDivida.get(p.dividaId) ?? []
    arr.push(p)
    parcelasPorDivida.set(p.dividaId, arr)
  }

  let mrrAtivoCentavos = 0
  let contratosAtivos = 0
  let contratosEmDia = 0
  let contratosAtrasados = 0
  let encerradosNoMes = 0
  let valorInadimplenteCentavos = 0

  const contratos: ItemContratoRecorrente[] = []

  for (const divida of base.dividas) {
    if (!divida.recorrente) continue

    const cliente = clientesPorId.get(divida.clienteId)
    const ps = parcelasPorDivida.get(divida.id) ?? []
    const pagas = ps.filter((p) => p.status === 'paga')
    const abertas = ps.filter((p) => p.status === 'aberta')
    const vencidas = abertas.filter((p) => parcelaVencida(p, hojeISO))

    const totalRecebidoCentavos = pagas.reduce((acc, p) => acc + reaisToCentavos(p.valor), 0)
    const valorMensalCentavos = reaisToCentavos(divida.valorTotal)
    const proximoVencimento =
      abertas.length > 0
        ? abertas.map((p) => p.vencimento).reduce((min, v) => (v < min ? v : min))
        : null

    let situacaoPagamento: SituacaoContratoRecorrente
    let encerradoEm: string | undefined

    if (divida.status === 'ativa') {
      contratosAtivos += 1
      mrrAtivoCentavos += valorMensalCentavos
      if (vencidas.length > 0) {
        situacaoPagamento = 'atrasado'
        contratosAtrasados += 1
        for (const v of vencidas) {
          valorInadimplenteCentavos += reaisToCentavos(v.valor)
        }
      } else {
        situacaoPagamento = 'em_dia'
        contratosEmDia += 1
      }
    } else {
      situacaoPagamento = 'encerrado'
      const dataEncerramento = isoTimestampToDate(divida.atualizadoEm)
      encerradoEm = dataEncerramento
      if (dataEncerramento.slice(0, 7) === mesReferencia) {
        encerradosNoMes += 1
      }
    }

    contratos.push({
      dividaId: divida.id,
      clienteId: divida.clienteId,
      clienteNome: cliente?.nomeCompleto ?? 'Cliente não identificado',
      descricao: obterDescricaoDivida(divida),
      valorMensal: centavosToReais(valorMensalCentavos),
      diaVencimento: divida.diaVencimento,
      status: divida.status,
      situacaoPagamento,
      proximoVencimento,
      parcelasPagas: pagas.length,
      totalRecebidoContrato: centavosToReais(totalRecebidoCentavos),
      encerradoEm,
    })
  }

  const pesoSituacao: Record<SituacaoContratoRecorrente, number> = {
    atrasado: 0,
    em_dia: 1,
    encerrado: 2,
  }
  contratos.sort((a, b) => {
    if (pesoSituacao[a.situacaoPagamento] !== pesoSituacao[b.situacaoPagamento]) {
      return pesoSituacao[a.situacaoPagamento] - pesoSituacao[b.situacaoPagamento]
    }
    return reaisToCentavos(b.valorMensal) - reaisToCentavos(a.valorMensal)
  })

  return {
    mesReferencia,
    mrrAtivo: centavosToReais(mrrAtivoCentavos),
    ticketMedioMensal:
      contratosAtivos > 0 ? centavosToReais(Math.round(mrrAtivoCentavos / contratosAtivos)) : 0,
    contratosAtivos,
    contratosEmDia,
    contratosAtrasados,
    encerradosNoMes,
    adimplenciaMensal:
      contratosAtivos > 0 ? arredondarPercentual((contratosEmDia / contratosAtivos) * 100) : 0,
    valorInadimplenteRecorrente: centavosToReais(valorInadimplenteCentavos),
    contratos,
  }
}

// ============================================================================
// 6. Ranking de Clientes (Bons Pagadores vs. Risco)
// ============================================================================

export type ClassificacaoCliente = 'bom_pagador' | 'atencao' | 'risco'
export type OrdenacaoRankingClientes = 'volume_pago' | 'pontualidade' | 'valor_vencido' | 'nome'

export interface ItemRankingCliente {
  clienteId: string
  clienteNome: string
  clienteTelefone: string
  totalPago: number
  totalEmAberto: number
  totalVencido: number
  parcelasPagas: number
  parcelasPagasNoPrazo: number
  parcelasPagasComAtraso: number
  parcelasVencidasAtuais: number
  maiorAtrasoAtualDias: number
  /** null quando não há parcelas pagas nem vencidas para calcular pontualidade */
  percentualPontualidade: number | null
  classificacao: ClassificacaoCliente
}

export interface RelatorioRankingClientesResult {
  hojeISO: string
  totalClientes: number
  qtdBonsPagadores: number
  qtdAtencao: number
  qtdRisco: number
  volumeTotalPago: number
  itens: ItemRankingCliente[]
}

export function rotuloClassificacaoCliente(c: ClassificacaoCliente): string {
  if (c === 'bom_pagador') return 'Bom Pagador'
  if (c === 'risco') return 'Risco'
  return 'Atenção'
}

export function classificarPerfilCliente(params: {
  parcelasPagas: number
  parcelasVencidasAtuais: number
  maiorAtrasoAtualDias: number
  percentualPontualidade: number | null
}): ClassificacaoCliente {
  const { parcelasPagas, parcelasVencidasAtuais, maiorAtrasoAtualDias, percentualPontualidade } =
    params

  if (
    parcelasVencidasAtuais >= 2 ||
    maiorAtrasoAtualDias > 15 ||
    (percentualPontualidade !== null && percentualPontualidade < 50)
  ) {
    return 'risco'
  }

  if (
    parcelasVencidasAtuais === 0 &&
    parcelasPagas > 0 &&
    percentualPontualidade !== null &&
    percentualPontualidade >= 80
  ) {
    return 'bom_pagador'
  }

  return 'atencao'
}

export function calcularRankingClientes(
  base: BaseDadosRelatorios,
  hojeISO: string = todayISO(),
  opcoes?: {
    filtroClassificacao?: 'todos' | ClassificacaoCliente
    ordenacao?: OrdenacaoRankingClientes
  },
): RelatorioRankingClientesResult {
  const parcelasPorCliente = new Map<string, Parcela[]>()
  for (const p of base.parcelas) {
    const arr = parcelasPorCliente.get(p.clienteId) ?? []
    arr.push(p)
    parcelasPorCliente.set(p.clienteId, arr)
  }

  const pagamentoPorParcela = new Map<string, Pagamento>()
  for (const pag of base.pagamentos) {
    pagamentoPorParcela.set(pag.parcelaId, pag)
  }

  let qtdBonsPagadores = 0
  let qtdAtencao = 0
  let qtdRisco = 0
  let volumeTotalPagoCentavos = 0

  const todos: ItemRankingCliente[] = base.clientes.map((cliente) => {
    const ps = parcelasPorCliente.get(cliente.id) ?? []

    let pagoCentavos = 0
    let abertoCentavos = 0
    let vencidoCentavos = 0
    let parcelasPagas = 0
    let parcelasPagasNoPrazo = 0
    let parcelasPagasComAtraso = 0
    let parcelasVencidasAtuais = 0
    let maiorAtrasoAtualDias = 0

    for (const p of ps) {
      const valCent = reaisToCentavos(p.valor)
      if (p.status === 'paga') {
        parcelasPagas += 1
        pagoCentavos += valCent
        const dataPgtoRef = pagamentoPorParcela.get(p.id)?.dataPagamento ?? p.pagoEm
        if (dataPgtoRef) {
          const diaPgto = isoTimestampToDate(dataPgtoRef)
          if (diaPgto <= p.vencimento) parcelasPagasNoPrazo += 1
          else parcelasPagasComAtraso += 1
        } else {
          parcelasPagasNoPrazo += 1
        }
      } else {
        abertoCentavos += valCent
        if (parcelaVencida(p, hojeISO)) {
          parcelasVencidasAtuais += 1
          vencidoCentavos += valCent
          const atraso = Math.max(1, diffDaysISO(p.vencimento, hojeISO))
          if (atraso > maiorAtrasoAtualDias) maiorAtrasoAtualDias = atraso
        }
      }
    }

    const totalAvaliadas = parcelasPagas + parcelasVencidasAtuais
    const percentualPontualidade =
      totalAvaliadas > 0 ? arredondarPercentual((parcelasPagasNoPrazo / totalAvaliadas) * 100) : null

    const classificacao = classificarPerfilCliente({
      parcelasPagas,
      parcelasVencidasAtuais,
      maiorAtrasoAtualDias,
      percentualPontualidade,
    })

    if (classificacao === 'bom_pagador') qtdBonsPagadores += 1
    else if (classificacao === 'risco') qtdRisco += 1
    else qtdAtencao += 1

    volumeTotalPagoCentavos += pagoCentavos

    return {
      clienteId: cliente.id,
      clienteNome: cliente.nomeCompleto,
      clienteTelefone: cliente.telefone,
      totalPago: centavosToReais(pagoCentavos),
      totalEmAberto: centavosToReais(abertoCentavos),
      totalVencido: centavosToReais(vencidoCentavos),
      parcelasPagas,
      parcelasPagasNoPrazo,
      parcelasPagasComAtraso,
      parcelasVencidasAtuais,
      maiorAtrasoAtualDias,
      percentualPontualidade,
      classificacao,
    }
  })

  const filtro = opcoes?.filtroClassificacao ?? 'todos'
  const ordenacao = opcoes?.ordenacao ?? 'volume_pago'

  const filtrados =
    filtro === 'todos' ? todos.slice() : todos.filter((item) => item.classificacao === filtro)

  filtrados.sort((a, b) => {
    if (ordenacao === 'nome') {
      return a.clienteNome.localeCompare(b.clienteNome, 'pt-BR')
    }
    if (ordenacao === 'pontualidade') {
      const pA = a.percentualPontualidade ?? -1
      const pB = b.percentualPontualidade ?? -1
      if (pB !== pA) return pB - pA
      return reaisToCentavos(b.totalPago) - reaisToCentavos(a.totalPago)
    }
    if (ordenacao === 'valor_vencido') {
      const diff = reaisToCentavos(b.totalVencido) - reaisToCentavos(a.totalVencido)
      if (diff !== 0) return diff
      return b.maiorAtrasoAtualDias - a.maiorAtrasoAtualDias
    }
    // volume_pago (padrão)
    const diff = reaisToCentavos(b.totalPago) - reaisToCentavos(a.totalPago)
    if (diff !== 0) return diff
    return (b.percentualPontualidade ?? -1) - (a.percentualPontualidade ?? -1)
  })

  return {
    hojeISO,
    totalClientes: todos.length,
    qtdBonsPagadores,
    qtdAtencao,
    qtdRisco,
    volumeTotalPago: centavosToReais(volumeTotalPagoCentavos),
    itens: filtrados,
  }
}
