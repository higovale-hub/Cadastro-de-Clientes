export const CUSTO_EDICAO_DIVIDA = 1

export type MotivoConsumoCredito =
  | 'lembrete_whatsapp'
  | 'edicao_divida'
  | 'consulta_documento'
  | 'cliente_cadastrado'
  | string

export type OrigemRecargaCredito =
  | 'cadastro'
  | 'backoffice'
  | 'assinatura_mensal'
  | 'assinatura_anual'
  | string

export interface ItemRecargaExtrato {
  id: string
  creditos: number
  valorReais: number
  origem: OrigemRecargaCredito
  criadoEm: string
}

export interface ItemConsumoExtrato {
  id: string
  creditos: number
  motivo: MotivoConsumoCredito
  referenciaId?: string | null
  criadoEm: string
}

export interface MovimentoExtratoCredito {
  id: string
  tipo: 'recarga' | 'consumo' | 'assinatura'
  motivo?: string
  titulo: string
  subtitulo?: string
  creditosDelta: number // positivo para recarga, negativo para consumo, 0 para assinatura
  valorReais?: number
  referenciaId?: string
  criadoEm: string
}

export interface ResumoExtratoCreditos {
  movimentos: MovimentoExtratoCredito[]
  totalCreditosRecarregados: number
  totalCreditosConsumidos: number
}

export function rotuloMotivoConsumo(motivo: string): string {
  switch (motivo) {
    case 'lembrete_whatsapp':
      return 'Lembrete de cobrança (WhatsApp)'
    case 'edicao_divida':
      return 'Alteração de dívida'
    case 'consulta_documento':
      return 'Consulta de CPF/CNPJ'
    case 'cliente_cadastrado':
      return 'Cadastro de cliente (legado)'
    default:
      return motivo
  }
}

export function rotuloOrigemRecarga(origem: string): string {
  switch (origem) {
    case 'cadastro':
      return 'Recarga inicial de créditos'
    case 'backoffice':
      return 'Recarga de créditos extras'
    case 'assinatura_mensal':
      return 'Renovação de assinatura (+30 dias)'
    case 'assinatura_anual':
      return 'Renovação de assinatura (+12 meses)'
    default:
      return origem
  }
}

/**
 * Consolida recargas e consumos de crédito em um extrato unificado ordenado
 * do mais recente para o mais antigo.
 */
export function montarExtratoCreditos(
  recargas: ItemRecargaExtrato[],
  consumos: ItemConsumoExtrato[],
  nomesReferencia?: Map<string, string>,
): ResumoExtratoCreditos {
  const movimentos: MovimentoExtratoCredito[] = []
  let totalCreditosRecarregados = 0
  let totalCreditosConsumidos = 0

  for (const r of recargas) {
    const ehAssinatura =
      r.origem === 'assinatura_mensal' || r.origem === 'assinatura_anual'
    if (r.creditos > 0) totalCreditosRecarregados += r.creditos
    movimentos.push({
      id: `rec-${r.id}`,
      tipo: ehAssinatura ? 'assinatura' : 'recarga',
      titulo: rotuloOrigemRecarga(r.origem),
      creditosDelta: r.creditos,
      valorReais: r.valorReais,
      criadoEm: r.criadoEm,
    })
  }

  for (const c of consumos) {
    totalCreditosConsumidos += c.creditos
    const refId = c.referenciaId ?? undefined
    const nomeRef = refId ? nomesReferencia?.get(refId) : undefined
    movimentos.push({
      id: `cons-${c.id}`,
      tipo: 'consumo',
      motivo: c.motivo,
      titulo: rotuloMotivoConsumo(c.motivo),
      subtitulo: nomeRef ?? (refId ? `Ref.: ${refId.slice(0, 8)}` : undefined),
      creditosDelta: -c.creditos,
      referenciaId: refId,
      criadoEm: c.criadoEm,
    })
  }

  movimentos.sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))

  return {
    movimentos,
    totalCreditosRecarregados,
    totalCreditosConsumidos,
  }
}
