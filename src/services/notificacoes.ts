import {
  montarResumoNotificacaoDia,
  type VencimentoDoDia,
} from '../domain/notificacoes'
import { todayISO } from '../domain/dates'

export type StatusPermissaoNotificacao = NotificationPermission | 'unsupported'

const CHAVE_PREF_ATIVADA = 'controle_clientes_notif_vencimentos_ativa_v1'
const CHAVE_ENVIADAS = 'controle_clientes_notif_vencimentos_enviadas_v1'

interface RegistroEnviadasPorEmpresa {
  [empresaId: string]: {
    data: string
    ids: string[]
  }
}

export function suportaNotificacoesNativas(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window
}

export function obterStatusPermissaoNotificacao(): StatusPermissaoNotificacao {
  if (!suportaNotificacoesNativas()) return 'unsupported'
  return window.Notification.permission
}

export function notificacoesEstaoHabilitadas(): boolean {
  if (typeof window === 'undefined') return false
  try {
    const valor = window.localStorage.getItem(CHAVE_PREF_ATIVADA)
    if (valor === null) return true
    return valor === 'true'
  } catch {
    return true
  }
}

export function definirNotificacoesHabilitadas(habilitadas: boolean): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(CHAVE_PREF_ATIVADA, habilitadas ? 'true' : 'false')
  } catch {
    // Ignora falha de quota/modo privado
  }
}

export async function solicitarPermissaoNotificacao(): Promise<StatusPermissaoNotificacao> {
  if (!suportaNotificacoesNativas()) return 'unsupported'
  const permissao = await window.Notification.requestPermission()
  if (permissao === 'granted') {
    definirNotificacoesHabilitadas(true)
  }
  return permissao
}

function lerRegistroEnviadas(): RegistroEnviadasPorEmpresa {
  if (typeof window === 'undefined') return {}
  try {
    const bruto = window.localStorage.getItem(CHAVE_ENVIADAS)
    if (!bruto) return {}
    const parsed = JSON.parse(bruto) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as RegistroEnviadasPorEmpresa) : {}
  } catch {
    return {}
  }
}

function salvarRegistroEnviadas(reg: RegistroEnviadasPorEmpresa): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(CHAVE_ENVIADAS, JSON.stringify(reg))
  } catch {
    // Ignora falha de armazenamento local
  }
}

export function obterIdsJaNotificadosHoje(empresaId: string, hojeISO = todayISO()): Set<string> {
  const reg = lerRegistroEnviadas()[empresaId]
  if (!reg || reg.data !== hojeISO) return new Set()
  return new Set(reg.ids)
}

export function marcarIdsNotificadosHoje(
  empresaId: string,
  ids: string[],
  hojeISO = todayISO(),
): void {
  const todos = lerRegistroEnviadas()
  const atual = todos[empresaId]
  const existentes = atual && atual.data === hojeISO ? atual.ids : []
  const combinados = Array.from(new Set([...existentes, ...ids]))
  todos[empresaId] = { data: hojeISO, ids: combinados }
  salvarRegistroEnviadas(todos)
}

export function limparHistoricoNotificacoes(empresaId?: string): void {
  if (typeof window === 'undefined') return
  try {
    if (!empresaId) {
      window.localStorage.removeItem(CHAVE_ENVIADAS)
      return
    }
    const todos = lerRegistroEnviadas()
    delete todos[empresaId]
    salvarRegistroEnviadas(todos)
  } catch {
    // Ignora falha de armazenamento local
  }
}

export async function dispararNotificacaoNativa(
  titulo: string,
  corpo: string,
  urlAlvo: string,
  tag: string,
): Promise<boolean> {
  if (obterStatusPermissaoNotificacao() !== 'granted') return false

  const opcoes = {
    body: corpo,
    icon: '/icon-192-v2.png',
    badge: '/icon-192-v2.png',
    tag,
    data: { url: urlAlvo },
  }

  // Prefere ServiceWorkerRegistration.showNotification (necessário em PWAs Android).
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.getRegistration()
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(titulo, opcoes)
        return true
      }
    } catch {
      // Cai no fallback abaixo
    }
  }

  try {
    const notificacao = new window.Notification(titulo, opcoes)
    notificacao.onclick = () => {
      window.focus()
      if (urlAlvo && window.location.pathname !== urlAlvo) {
        window.location.assign(urlAlvo)
      }
      notificacao.close()
    }
    return true
  } catch {
    return false
  }
}

/**
 * Verifica se existem vencimentos de hoje ainda não notificados para `empresaId`
 * e dispara uma notificação nativa caso o usuário tenha concedido permissão e
 * mantido os alertas habilitados.
 */
export async function verificarENotificarVencimentosHoje(
  empresaId: string,
  itens: VencimentoDoDia[],
  hojeISO = todayISO(),
): Promise<boolean> {
  if (!empresaId || itens.length === 0) return false
  if (obterStatusPermissaoNotificacao() !== 'granted') return false
  if (!notificacoesEstaoHabilitadas()) return false

  const jaNotificados = obterIdsJaNotificadosHoje(empresaId, hojeISO)
  const novos = itens.filter((i) => !jaNotificados.has(i.parcelaId))
  if (novos.length === 0) return false

  const resumo = montarResumoNotificacaoDia(novos)
  if (!resumo) return false

  const tag = `vencimentos-${empresaId}-${hojeISO}`
  const enviada = await dispararNotificacaoNativa(
    resumo.titulo,
    resumo.corpo,
    resumo.urlAlvo,
    tag,
  )
  if (enviada) {
    marcarIdsNotificadosHoje(
      empresaId,
      novos.map((i) => i.parcelaId),
      hojeISO,
    )
  }
  return enviada
}
