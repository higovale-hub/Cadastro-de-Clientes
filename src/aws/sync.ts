import { db } from '../db/db'
import { obterEmpresaAtivaId } from '../db/tenant'
import { getCloudAdapter, nuvemAtiva } from './adapters'
import type {
  CloudAdapter,
  ClienteRemoto,
  DividaRemota,
  ParcelaRemota,
  PagamentoRemoto,
} from './adapters/types'

// Camada de sincronização Dexie (local) <-> nuvem (via CloudAdapter).
//
// Estratégia:
// - O Dexie é a base offline. Cada registro tem `syncStatus`:
//   'local' = criado/alterado offline e ainda não enviado;
//   'sincronizado' = em dia com a nuvem.
// - ISOLAMENTO MULTI-TENANT: tanto push quanto pull operam exclusivamente
//   no `empresaId` ativo, nunca misturando dados de empresas diferentes.
// - DELEÇÕES (tombstones): parcelas removidas na edição de dívida ficam em
//   `db.delecoesPendentes`, são deletadas na nuvem antes do pull e ignoradas
//   no pull enquanto pendentes (evita "parcelas zumbis").
// - RECONCILIAÇÃO DE CRÉDITOS: envia `ConsumoCredito` pendentes, soma o delta
//   efetivamente enviado e aplica esse delta sobre o saldo mais recente da
//   empresa na nuvem, atualizando o saldo local em seguida (preserva recargas
//   feitas no backoffice e operações concorrentes).
// - RESILIÊNCIA: erros em itens individuais são registrados sem abortar os
//   demais itens nem o pull.

type Estado = 'ocioso' | 'sincronizando'

let estado: Estado = 'ocioso'
const ouvintes = new Set<() => void>()

export interface StatusSync {
  estado: Estado
  pendencias: number
  ultimoErro: string | null
  ultimaSync: string | null
}

let ultimoErro: string | null = null
let timerDebounce: ReturnType<typeof setTimeout> | null = null

export function assinarSync(fn: () => void): () => void {
  ouvintes.add(fn)
  return () => ouvintes.delete(fn)
}

function notificar() {
  for (const fn of ouvintes) fn()
}

export async function contarPendencias(): Promise<number> {
  const empresaId = obterEmpresaAtivaId()
  if (!empresaId) return 0

  const [c, d, p, pg, cons, dels] = await Promise.all([
    db.clientes
      .where('syncStatus')
      .equals('local')
      .filter((i) => i.empresaId === empresaId)
      .count(),
    db.dividas
      .where('syncStatus')
      .equals('local')
      .filter((i) => i.empresaId === empresaId)
      .count(),
    db.parcelas
      .where('syncStatus')
      .equals('local')
      .filter((i) => i.empresaId === empresaId)
      .count(),
    db.pagamentos
      .where('syncStatus')
      .equals('local')
      .filter((i) => i.empresaId === empresaId)
      .count(),
    db.consumos
      .where('syncStatus')
      .equals('local')
      .filter((i) => i.empresaId === empresaId)
      .count(),
    db.delecoesPendentes.where('empresaId').equals(empresaId).count(),
  ])
  return c + d + p + pg + cons + dels
}

export async function obterStatus(): Promise<StatusSync> {
  const pendencias = await contarPendencias()
  const ultimaSync = (await db.syncMeta.get('ultimaSync'))?.valor ?? null
  return { estado, pendencias, ultimoErro, ultimaSync }
}

async function marcarSincronizado(
  tabela: 'clientes' | 'dividas' | 'parcelas' | 'pagamentos' | 'consumos',
  id: string,
) {
  await db.table(tabela).update(id, { syncStatus: 'sincronizado' })
}

function mensagemErro(e: unknown): string {
  return e instanceof Error ? e.message : 'Erro de sincronização.'
}

// ---------- PUSH ----------

async function pushDelecoes(adapter: CloudAdapter, empresaId: string, erros: string[]) {
  const pendentes = await db.delecoesPendentes.where('empresaId').equals(empresaId).toArray()
  for (const del of pendentes) {
    try {
      if (del.tabela === 'parcelas') {
        await adapter.deletarParcela(del.id)
      }
      await db.delecoesPendentes.delete(del.id)
    } catch (e) {
      erros.push(mensagemErro(e))
    }
  }
}

// Envia consumos de crédito pendentes e reconcilia o saldo da empresa na nuvem
// aplicando apenas o delta recém-enviado (sem sobrescrever recargas do backoffice).
async function pushConsumosEReconciliarSaldo(
  adapter: CloudAdapter,
  empresaId: string,
  erros: string[],
) {
  const pendentes = await db.consumos
    .where('syncStatus')
    .equals('local')
    .filter((c) => c.empresaId === empresaId)
    .toArray()

  let creditosEnviados = 0
  const usaLambdaSegura = Boolean(adapter.consumirCreditosSeguro)

  for (const c of pendentes) {
    try {
      if (adapter.consumirCreditosSeguro) {
        // SEC-01/SEC-03: débito condicional atômico e gravação de ConsumoCredito no servidor.
        await adapter.consumirCreditosSeguro({
          consumoId: c.id,
          creditos: c.creditos,
          motivo: c.motivo,
          referenciaId: c.referenciaId ?? null,
          empresaId: c.empresaId,
        })
      } else {
        await adapter.criarConsumo({
          id: c.id,
          empresaId: c.empresaId,
          creditos: c.creditos,
          motivo: c.motivo,
          referenciaId: c.referenciaId ?? null,
          criadoEm: c.criadoEm,
        })
      }
      await marcarSincronizado('consumos', c.id)
      creditosEnviados += c.creditos
    } catch (e) {
      erros.push(mensagemErro(e))
    }
  }

  try {
    const empresaRemota = await adapter.obterEmpresa(empresaId)
    if (!empresaRemota) return

    let empresaAtualizada = empresaRemota
    // Quando a Lambda segura foi usada, ela já debitou atomicamente na tabela Empresa;
    // no modo local (sem Lambda), aplica o delta diretamente via adapter.salvarEmpresa.
    if (creditosEnviados > 0 && !usaLambdaSegura) {
      const novoSaldo = Math.max(0, empresaRemota.saldoCreditos - creditosEnviados)
      empresaAtualizada = {
        ...empresaRemota,
        saldoCreditos: novoSaldo,
        atualizadoEm: new Date().toISOString(),
      }
      await adapter.salvarEmpresa(empresaAtualizada)
    }

    // Atualiza o saldo local com o estado reconciliado da nuvem (trazendo recargas).
    // Se ainda restaram consumos locais não enviados por erro, preserva o débito local deles.
    const consumosRestantes = await db.consumos
      .where('syncStatus')
      .equals('local')
      .filter((c) => c.empresaId === empresaId)
      .toArray()
    const pendenteLocal = consumosRestantes.reduce((s, c) => s + c.creditos, 0)

    await db.empresas.put({
      id: empresaAtualizada.id,
      nome: empresaAtualizada.nome,
      documento: empresaAtualizada.documento ?? undefined,
      documentoBusca: empresaAtualizada.documentoBusca ?? undefined,
      plano: empresaAtualizada.plano ?? undefined,
      statusAssinatura: empresaAtualizada.statusAssinatura ?? undefined,
      assinaturaValidaAte: empresaAtualizada.assinaturaValidaAte ?? undefined,
      valorMensal: empresaAtualizada.valorMensal ?? undefined,
      saldoCreditos: Math.max(0, empresaAtualizada.saldoCreditos - pendenteLocal),
      criadoEm: empresaAtualizada.criadoEm,
      atualizadoEm: empresaAtualizada.atualizadoEm,
      syncStatus: pendenteLocal > 0 ? 'local' : 'sincronizado',
    })
  } catch (e) {
    erros.push(mensagemErro(e))
  }
}

async function pushClientes(adapter: CloudAdapter, empresaId: string, erros: string[]) {
  const pendentes = await db.clientes
    .where('syncStatus')
    .equals('local')
    .filter((c) => c.empresaId === empresaId)
    .toArray()
  for (const c of pendentes) {
    try {
      await adapter.salvarCliente({
        id: c.id,
        empresaId: c.empresaId,
        nomeCompleto: c.nomeCompleto,
        nomeBusca: c.nomeBusca,
        telefone: c.telefone,
        documento: c.documento ?? null,
        documentoBusca: c.documentoBusca ?? null,
        email: c.email ?? null,
        endereco: c.endereco ?? null,
        criadoEm: c.criadoEm,
        atualizadoEm: c.atualizadoEm,
      })
      await marcarSincronizado('clientes', c.id)
    } catch (e) {
      erros.push(mensagemErro(e))
    }
  }
}

async function pushDividas(adapter: CloudAdapter, empresaId: string, erros: string[]) {
  const pendentes = await db.dividas
    .where('syncStatus')
    .equals('local')
    .filter((d) => d.empresaId === empresaId)
    .toArray()
  for (const d of pendentes) {
    try {
      await adapter.salvarDivida({
        id: d.id,
        empresaId: d.empresaId,
        clienteId: d.clienteId,
        descricao: d.descricao ?? null,
        valorTotal: d.valorTotal,
        numeroParcelas: d.numeroParcelas,
        diaVencimento: d.diaVencimento,
        primeiraData: d.primeiraData,
        recorrente: d.recorrente ?? false,
        status: d.status,
        criadoEm: d.criadoEm,
        atualizadoEm: d.atualizadoEm,
      })
      await marcarSincronizado('dividas', d.id)
    } catch (e) {
      erros.push(mensagemErro(e))
    }
  }
}

async function pushParcelas(adapter: CloudAdapter, empresaId: string, erros: string[]) {
  const pendentes = await db.parcelas
    .where('syncStatus')
    .equals('local')
    .filter((p) => p.empresaId === empresaId)
    .toArray()
  for (const p of pendentes) {
    try {
      await adapter.salvarParcela({
        id: p.id,
        empresaId: p.empresaId,
        dividaId: p.dividaId,
        clienteId: p.clienteId,
        numero: p.numero,
        valor: p.valor,
        vencimento: p.vencimento,
        status: p.status,
        pagoEm: p.pagoEm ?? null,
        ultimoLembreteEm: p.ultimoLembreteEm ?? null,
        atualizadoEm: p.atualizadoEm,
      })
      await marcarSincronizado('parcelas', p.id)
    } catch (e) {
      erros.push(mensagemErro(e))
    }
  }
}

async function pushPagamentos(adapter: CloudAdapter, empresaId: string, erros: string[]) {
  const pendentes = await db.pagamentos
    .where('syncStatus')
    .equals('local')
    .filter((pg) => pg.empresaId === empresaId)
    .toArray()
  for (const pg of pendentes) {
    try {
      await adapter.criarPagamento({
        id: pg.id,
        empresaId: pg.empresaId,
        parcelaId: pg.parcelaId,
        dividaId: pg.dividaId,
        clienteId: pg.clienteId,
        valorPago: pg.valorPago,
        dataPagamento: pg.dataPagamento,
      })
      await marcarSincronizado('pagamentos', pg.id)
    } catch (e) {
      erros.push(mensagemErro(e))
    }
  }
}

// ---------- PULL ----------

// Grava um registro da nuvem no Dexie com last-write-wins, respeitando
// isolamento multi-tenant, pendências locais e tombstones de deleção.
async function mesclarLocal<T extends { id: string; empresaId: string; atualizadoEm?: string | null }>(
  tabela: 'clientes' | 'dividas' | 'parcelas' | 'pagamentos',
  remoto: T,
  empresaIdAtiva: string,
  temAtualizadoEm: boolean,
  idsDeletadosPendentes?: Set<string>,
) {
  if (remoto.empresaId !== empresaIdAtiva) return
  if (idsDeletadosPendentes?.has(remoto.id)) return

  const local = await db.table(tabela).get(remoto.id)
  if (local) {
    if (local.syncStatus === 'local') return // pendente local não é sobrescrito
    if (temAtualizadoEm) {
      const remotoEm = (remoto.atualizadoEm ?? '') as string
      const localEm = (local.atualizadoEm ?? '') as string
      if (remotoEm <= localEm) return
    }
  }
  await db.table(tabela).put({ ...remoto, syncStatus: 'sincronizado' })
}

async function pullTudo(adapter: CloudAdapter, empresaId: string) {
  const delecoesRestantes = await db.delecoesPendentes
    .where('empresaId')
    .equals(empresaId)
    .toArray()
  const idsParcelasDeletadas = new Set(
    delecoesRestantes.filter((d) => d.tabela === 'parcelas').map((d) => d.id),
  )

  const [clientes, dividas, parcelas, pagamentos]: [
    ClienteRemoto[],
    DividaRemota[],
    ParcelaRemota[],
    PagamentoRemoto[],
  ] = await Promise.all([
    adapter.listarClientes(empresaId),
    adapter.listarDividas(empresaId),
    adapter.listarParcelas(empresaId),
    adapter.listarPagamentos(empresaId),
  ])

  for (const c of clientes) {
    await mesclarLocal(
      'clientes',
      {
        ...c,
        documento: c.documento ?? undefined,
        documentoBusca: c.documentoBusca ?? undefined,
        email: c.email ?? undefined,
        endereco: c.endereco ?? undefined,
      },
      empresaId,
      true,
    )
  }

  for (const d of dividas) {
    await mesclarLocal(
      'dividas',
      {
        ...d,
        descricao: d.descricao ?? undefined,
        recorrente: d.recorrente ?? undefined,
      },
      empresaId,
      true,
    )
  }

  for (const p of parcelas) {
    await mesclarLocal(
      'parcelas',
      {
        ...p,
        pagoEm: p.pagoEm ?? undefined,
        ultimoLembreteEm: p.ultimoLembreteEm ?? undefined,
      },
      empresaId,
      true,
      idsParcelasDeletadas,
    )
  }

  for (const pg of pagamentos) {
    await mesclarLocal('pagamentos', pg, empresaId, false)
  }
}

// ---------- Orquestração ----------

export async function sincronizar(): Promise<void> {
  if (!nuvemAtiva()) return
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return
  if (estado === 'sincronizando') return

  const empresaId = obterEmpresaAtivaId()
  if (!empresaId) return

  const adapter = await getCloudAdapter()
  if (!adapter) return

  estado = 'sincronizando'
  ultimoErro = null
  notificar()

  const erros: string[] = []
  try {
    // 1. Propaga deleções antes de tudo para não ressuscitar registros no pull.
    await pushDelecoes(adapter, empresaId, erros)
    // 2. Envia consumos de crédito e reconcilia saldo com a nuvem via delta.
    await pushConsumosEReconciliarSaldo(adapter, empresaId, erros)
    // 3. Envia entidades de negócio pendentes (tolerante a falhas por item).
    await pushClientes(adapter, empresaId, erros)
    await pushDividas(adapter, empresaId, erros)
    await pushParcelas(adapter, empresaId, erros)
    await pushPagamentos(adapter, empresaId, erros)
    // 4. Baixa atualizações da empresa ativa da nuvem.
    await pullTudo(adapter, empresaId)

    if (erros.length > 0) {
      ultimoErro = erros[0]
    } else {
      await db.syncMeta.put({ chave: 'ultimaSync', valor: new Date().toISOString() })
    }
  } catch (e) {
    ultimoErro = mensagemErro(e)
  } finally {
    estado = 'ocioso'
    notificar()
  }
}

// Agenda uma sincronização automática após mutações locais (com debounce)
// para evitar múltiplas rajadas de chamadas quando o usuário edita vários itens.
export function agendarSync(atrasoMs = 2000): void {
  if (!nuvemAtiva()) return
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return
  if (timerDebounce) clearTimeout(timerDebounce)
  timerDebounce = setTimeout(() => {
    timerDebounce = null
    void sincronizar()
  }, atrasoMs)
}

export function cancelarSyncAgendado(): void {
  if (timerDebounce) {
    clearTimeout(timerDebounce)
    timerDebounce = null
  }
}

let listenerRegistrado = false
export function iniciarSyncAutomatico() {
  if (listenerRegistrado) return
  listenerRegistrado = true
  window.addEventListener('online', () => {
    void sincronizar()
  })
}
