import type { Cliente, Divida, Parcela } from '../db/types'
import { todayISO } from './dates'
import { formatBRL } from './money'

export interface VencimentoDoDia {
  parcelaId: string
  dividaId: string
  clienteId: string
  clienteNome: string
  descricaoDivida?: string
  recorrente: boolean
  numeroParcela: number
  valor: number
  vencimento: string // YYYY-MM-DD
}

export interface ResumoNotificacaoDia {
  titulo: string
  corpo: string
  urlAlvo: string
}

/**
 * Filtra todas as parcelas em aberto com vencimento exatamente igual a `hojeISO`
 * e retorna os itens enriquecidos com dados do cliente e da dívida, ordenados
 * alfabeticamente pelo nome do cliente.
 */
export function listarVencimentosDoDia(
  clientes: Cliente[],
  dividas: Divida[],
  parcelas: Parcela[],
  hojeISO: string = todayISO(),
): VencimentoDoDia[] {
  const clientesPorId = new Map(clientes.map((c) => [c.id, c]))
  const dividasPorId = new Map(dividas.map((d) => [d.id, d]))

  const itens: VencimentoDoDia[] = []
  for (const p of parcelas) {
    if (p.status !== 'aberta' || p.vencimento !== hojeISO) continue
    const cliente = clientesPorId.get(p.clienteId)
    if (!cliente) continue
    const divida = dividasPorId.get(p.dividaId)
    itens.push({
      parcelaId: p.id,
      dividaId: p.dividaId,
      clienteId: p.clienteId,
      clienteNome: cliente.nomeCompleto,
      descricaoDivida: divida?.descricao,
      recorrente: Boolean(divida?.recorrente),
      numeroParcela: p.numero,
      valor: p.valor,
      vencimento: p.vencimento,
    })
  }

  itens.sort((a, b) => {
    const cmpNome = a.clienteNome.localeCompare(b.clienteNome, 'pt-BR')
    if (cmpNome !== 0) return cmpNome
    return a.numeroParcela - b.numeroParcela
  })

  return itens
}

/**
 * Soma o valor total das parcelas que vencem hoje.
 */
export function somarVencimentosDoDia(itens: VencimentoDoDia[]): number {
  return Number(itens.reduce((acc, item) => acc + item.valor, 0).toFixed(2))
}

/**
 * Monta título, corpo e rota de destino para a notificação do dia.
 */
export function montarResumoNotificacaoDia(
  itens: VencimentoDoDia[],
): ResumoNotificacaoDia | null {
  if (itens.length === 0) return null

  if (itens.length === 1) {
    const item = itens[0]
    const detalhe = item.descricaoDivida
      ? ` — ${item.descricaoDivida}`
      : item.recorrente
        ? ' — Mensalidade'
        : ` (Parcela #${item.numeroParcela})`
    return {
      titulo: 'Dívida vence hoje',
      corpo: `${item.clienteNome}${detalhe} · ${formatBRL(item.valor)}`,
      urlAlvo: `/clientes/${item.clienteId}`,
    }
  }

  const total = somarVencimentosDoDia(itens)
  const nomesUnicos = Array.from(new Set(itens.map((i) => i.clienteNome)))
  const exibidos = nomesUnicos.slice(0, 2).join(', ')
  const restantes = nomesUnicos.length - 2
  const sufixoNomes = restantes > 0 ? ` (+${restantes})` : ''

  return {
    titulo: `${itens.length} dívidas vencem hoje`,
    corpo: `Total ${formatBRL(total)} · ${exibidos}${sufixoNomes}`,
    urlAlvo: '/clientes',
  }
}
