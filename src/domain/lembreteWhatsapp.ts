import { formatBR, pad2, todayISO, toISODate } from './dates'
import { formatBRL } from './money'
import { apenasDigitos } from './text'

export const CUSTO_CREDITO_LEMBRETE_WHATSAPP = 1

/**
 * Normaliza telefone brasileiro para formato internacional sem "+" (55 + DDD + número).
 * Retorna null se o telefone não possuir quantidade válida de dígitos (10 ou 11 sem DDI).
 */
export function normalizarTelefoneWhatsappBR(telefone: string): string | null {
  const digitos = apenasDigitos(telefone)
  if (digitos.length === 10 || digitos.length === 11) {
    return `55${digitos}`
  }
  if ((digitos.length === 12 || digitos.length === 13) && digitos.startsWith('55')) {
    return digitos
  }
  return null
}

export interface DadosMensagemLembrete {
  nomeCliente: string
  nomeEmpresa: string
  valor: number
  vencimentoISO: string // YYYY-MM-DD
  numeroParcela: number
  descricaoDivida?: string
  recorrente?: boolean
  hojeISO?: string
}

/**
 * Monta mensagem padronizada de cobrança via WhatsApp em português.
 */
export function montarMensagemLembreteCobranca(dados: DadosMensagemLembrete): string {
  const hoje = dados.hojeISO ?? todayISO()
  const valorFmt = formatBRL(dados.valor)
  const dataFmt = formatBR(dados.vencimentoISO)
  const refDivida = dados.descricaoDivida
    ? ` (${dados.descricaoDivida})`
    : dados.recorrente
      ? ' (Mensalidade)'
      : ''

  let situacao: string
  if (dados.vencimentoISO < hoje) {
    situacao = `venceu em ${dataFmt}`
  } else if (dados.vencimentoISO === hoje) {
    situacao = `vence hoje (${dataFmt})`
  } else {
    situacao = `vence em ${dataFmt}`
  }

  return `Olá, ${dados.nomeCliente}! Lembrete de ${dados.nomeEmpresa}: a parcela #${dados.numeroParcela}${refDivida} no valor de ${valorFmt} ${situacao}. Caso já tenha efetuado o pagamento, por favor desconsidere.`
}

/**
 * Verifica se já houve envio de lembrete para esta parcela na data local `hojeISO`.
 */
export function jaEnviouLembreteHoje(
  ultimoLembreteEm: string | null | undefined,
  hojeISO: string = todayISO(),
): boolean {
  if (!ultimoLembreteEm) return false
  const d = new Date(ultimoLembreteEm)
  if (Number.isNaN(d.getTime())) return false
  const dataLocal = toISODate(d.getFullYear(), d.getMonth() + 1, d.getDate())
  return dataLocal === hojeISO
}

/**
 * Formata o carimbo ISO no padrão "Lembrete enviado em DD/MM às HH:mm".
 */
export function formatarSeloLembreteEnviado(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return 'Lembrete enviado'
  const dia = pad2(d.getDate())
  const mes = pad2(d.getMonth() + 1)
  const hora = pad2(d.getHours())
  const min = pad2(d.getMinutes())
  return `Lembrete enviado em ${dia}/${mes} às ${hora}:${min}`
}

/**
 * Monta URL oficial wa.me com mensagem pré-preenchida (fallback assistido).
 */
export function montarLinkWhatsappComMensagem(telefoneE164: string, mensagem: string): string {
  return `https://wa.me/${telefoneE164}?text=${encodeURIComponent(mensagem)}`
}
