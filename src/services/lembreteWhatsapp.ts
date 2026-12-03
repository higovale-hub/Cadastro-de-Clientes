import { db } from '../db/db'
import {
  consumirCreditosServicoExtra,
  obterEmpresaAtiva,
  SaldoInsuficienteError,
} from '../db/repo'
import { exigirEmpresaAtiva } from '../db/tenant'
import type { Cliente, Divida, Parcela } from '../db/types'
import { getCloudAdapter, nuvemAtiva } from '../aws/adapters'
import { agendarSync } from '../aws/sync'
import {
  CUSTO_CREDITO_LEMBRETE_WHATSAPP,
  jaEnviouLembreteHoje,
  montarLinkWhatsappComMensagem,
  montarMensagemLembreteCobranca,
  normalizarTelefoneWhatsappBR,
} from '../domain/lembreteWhatsapp'
import { todayISO } from '../domain/dates'

export interface PayloadDisparoWhatsapp {
  empresaId: string
  parcelaId: string
  telefoneE164: string
  mensagem: string
}

export interface ResultadoDisparoExterno {
  modo: 'api' | 'assistido'
  linkWhatsapp?: string
}

export type ProvedorEnvioWhatsapp = (
  payload: PayloadDisparoWhatsapp,
) => Promise<ResultadoDisparoExterno>

export interface ResultadoLembreteWhatsapp {
  modo: 'api' | 'assistido'
  enviadoEm: string
  mensagem: string
  linkWhatsapp?: string
}

/**
 * Provedor padrão de disparo:
 * - Quando `VITE_WHATSAPP_API_URL` está configurada, envia via endpoint HTTPS
 *   de backend (ex.: Lambda conectada à Meta Cloud API) sem expor tokens no cliente.
 * - Caso contrário, retorna modo assistido com link `wa.me` pronto para envio imediato.
 */
async function provedorPadraoWhatsapp(
  payload: PayloadDisparoWhatsapp,
): Promise<ResultadoDisparoExterno> {
  const endpoint = (import.meta.env.VITE_WHATSAPP_API_URL as string | undefined)?.trim()
  if (endpoint) {
    const seguro =
      endpoint.startsWith('https://') || endpoint.startsWith('http://localhost')
    if (!seguro) {
      throw new Error('Configuração inválida do endpoint de WhatsApp (requer HTTPS).')
    }

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 15000)
    let resp: Response
    try {
      resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      })
    } catch {
      throw new Error(
        'Não foi possível conectar ao serviço de WhatsApp. Verifique sua conexão e tente novamente.',
      )
    } finally {
      clearTimeout(timeout)
    }

    if (!resp.ok) {
      throw new Error(
        'O serviço de WhatsApp não confirmou o envio. Nenhum crédito foi debitado; tente novamente.',
      )
    }
    return { modo: 'api' }
  }

  return {
    modo: 'assistido',
    linkWhatsapp: montarLinkWhatsappComMensagem(payload.telefoneE164, payload.mensagem),
  }
}

/**
 * Valida pré-condições (parcela aberta, telefone válido, duplicidade diária, saldo),
 * aciona o provedor de WhatsApp e SOMENTE após confirmação debita 1 crédito extra e
 * registra `ultimoLembreteEm` na parcela (US-04).
 */
export async function enviarLembreteWhatsappParcela(params: {
  cliente: Cliente
  divida: Divida
  parcela: Parcela
  provedor?: ProvedorEnvioWhatsapp
  hojeISO?: string
}): Promise<ResultadoLembreteWhatsapp> {
  const empresaId = exigirEmpresaAtiva()
  const { cliente, divida, parcela } = params
  const hoje = params.hojeISO ?? todayISO()

  if (parcela.empresaId !== empresaId || cliente.empresaId !== empresaId) {
    throw new Error('Parcela não pertence à empresa ativa.')
  }
  if (parcela.status !== 'aberta') {
    throw new Error('Esta parcela já foi paga.')
  }

  const telefoneE164 = normalizarTelefoneWhatsappBR(cliente.telefone)
  if (!telefoneE164) {
    throw new Error(
      'Telefone do cliente inválido para WhatsApp. Informe DDD + número válido no cadastro.',
    )
  }

  if (jaEnviouLembreteHoje(parcela.ultimoLembreteEm, hoje)) {
    throw new Error('Já foi enviado um lembrete para esta parcela hoje.')
  }

  const empresa = await obterEmpresaAtiva()
  if (!empresa) {
    throw new Error('Empresa ativa não encontrada.')
  }
  if (empresa.saldoCreditos < CUSTO_CREDITO_LEMBRETE_WHATSAPP) {
    throw new SaldoInsuficienteError(
      'Saldo de créditos extras insuficiente (necessário 1 crédito). Recarregue para enviar lembretes via WhatsApp.',
    )
  }

  // SEC-03: em produção (Amplify online e sem provedor injetado em teste),
  // executa validação JWT Cognito + disparo Meta Cloud API + débito condicional
  // atômico (saldoCreditos >= 1) diretamente na Lambda enviarWhatsapp.
  const online = typeof navigator === 'undefined' || navigator.onLine !== false
  if (!params.provedor && nuvemAtiva() && online) {
    const adapter = await getCloudAdapter()
    if (adapter?.enviarLembreteWhatsappSeguro) {
      const resLambda = await adapter.enviarLembreteWhatsappSeguro({
        parcelaId: parcela.id,
        empresaId,
      })
      await db.empresas.update(empresaId, {
        saldoCreditos: resLambda.novoSaldo,
        atualizadoEm: resLambda.enviadoEm,
        syncStatus: 'sincronizado',
      })
      await db.parcelas.update(parcela.id, {
        ultimoLembreteEm: resLambda.enviadoEm,
        atualizadoEm: resLambda.enviadoEm,
        syncStatus: 'sincronizado',
      })
      return {
        modo: resLambda.modo,
        enviadoEm: resLambda.enviadoEm,
        mensagem: resLambda.mensagem,
        linkWhatsapp: resLambda.linkWhatsapp ?? undefined,
      }
    }
  }

  const mensagem = montarMensagemLembreteCobranca({
    nomeCliente: cliente.nomeCompleto,
    nomeEmpresa: empresa.nome,
    valor: parcela.valor,
    vencimentoISO: parcela.vencimento,
    numeroParcela: parcela.numero,
    descricaoDivida: divida.descricao,
    recorrente: divida.recorrente,
    hojeISO: hoje,
  })

  // Dispara ANTES de debitar crédito: se falhar por rede/API, nenhum crédito é perdido.
  const provedor = params.provedor ?? provedorPadraoWhatsapp
  const resultado = await provedor({
    empresaId,
    parcelaId: parcela.id,
    telefoneE164,
    mensagem,
  })

  const enviadoEm = new Date().toISOString()
  await consumirCreditosServicoExtra({
    creditos: CUSTO_CREDITO_LEMBRETE_WHATSAPP,
    motivo: 'lembrete_whatsapp',
    referenciaId: parcela.id,
  })

  await db.parcelas.update(parcela.id, {
    ultimoLembreteEm: enviadoEm,
    atualizadoEm: enviadoEm,
    syncStatus: 'local',
  })
  agendarSync()

  return {
    modo: resultado.modo,
    enviadoEm,
    mensagem,
    linkWhatsapp: resultado.linkWhatsapp,
  }
}
