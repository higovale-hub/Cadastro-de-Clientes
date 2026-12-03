import { getCloudAdapter } from './adapters'
import { normalizarEmail } from './constants'
import { apenasDigitos } from '../domain/text'
import { validarEmail } from '../domain/validacoes'
import {
  calcularNovaValidadeAssinatura,
  normalizarPlanoEmpresa,
  PLANOS,
  type PlanoEmpresa,
  type StatusAssinatura,
} from '../domain/planos'
import { db } from '../db/db'
import type {
  EmpresaRemota,
  RecargaRemota,
  ConsumoCreditoRemoto,
  UsuarioAutorizadoRemoto,
} from './adapters/types'

// Preço de referência por crédito (usado só para exibir valor em R$).
export const PRECO_REFERENCIA_POR_CREDITO = 1.0

// Pacotes de recarga pré-paga (ver DESIGN_BACKOFFICE.md).
export interface PacoteCredito {
  id: string
  nome: string
  creditos: number
  precoReais: number
}

export const PACOTES: PacoteCredito[] = [
  { id: 'inicial', nome: 'Inicial', creditos: 50, precoReais: 49.9 },
  { id: 'padrao', nome: 'Padrão', creditos: 200, precoReais: 169.0 },
  { id: 'pro', nome: 'Pro', creditos: 500, precoReais: 349.0 },
  { id: 'empresarial', nome: 'Empresarial', creditos: 1000, precoReais: 599.0 },
]

function novoId(): string {
  return crypto.randomUUID()
}

export interface DadosNovaEmpresa {
  nomeEmpresa: string
  documento?: string
  emailAdmin: string
  nomeAdmin?: string
  plano?: PlanoEmpresa
  assinaturaValidaAte?: string | null
  pacote?: PacoteCredito | null
}

export interface ResultadoNovaEmpresa {
  empresaId: string
}

// Cria uma empresa com o primeiro usuário (admin_empresa), plano de assinatura
// e eventual recarga inicial de créditos extras. Em caso de falha parcial,
// executa compensação removendo os registros já criados para não deixar dados órfãos.
export async function criarEmpresaComRecarga(
  dados: DadosNovaEmpresa,
): Promise<ResultadoNovaEmpresa> {
  const nomeEmpresa = dados.nomeEmpresa.trim()
  if (!nomeEmpresa) throw new Error('Informe o nome da empresa.')

  const email = normalizarEmail(dados.emailAdmin)
  if (!validarEmail(email)) throw new Error('Informe um e-mail válido.')

  const creditosIniciais = dados.pacote?.creditos ?? 0
  if (
    dados.pacote &&
    (!Number.isInteger(dados.pacote.creditos) || dados.pacote.creditos < 0)
  ) {
    throw new Error('Pacote de créditos inválido.')
  }

  const plano: PlanoEmpresa = dados.plano ?? 'essencial'
  const defPlano = PLANOS[plano]
  const assinaturaValidaAte =
    plano === 'gratis'
      ? null
      : dados.assinaturaValidaAte && /^\d{4}-\d{2}-\d{2}$/.test(dados.assinaturaValidaAte)
        ? dados.assinaturaValidaAte
        : calcularNovaValidadeAssinatura(null, 30)

  const adapter = await getCloudAdapter()
  if (!adapter) throw new Error('Nuvem não disponível.')

  // Impede e-mail já vinculado a outra empresa.
  const existente = await adapter.buscarUsuarioPorEmail(email)
  if (existente) throw new Error('Este e-mail já está vinculado a uma empresa.')

  const agora = new Date().toISOString()
  const empresaId = novoId()
  const usuarioId = novoId()
  const documento = dados.documento?.trim() || null

  const empresa: EmpresaRemota = {
    id: empresaId,
    nome: nomeEmpresa,
    documento,
    documentoBusca: documento ? apenasDigitos(documento) : null,
    plano,
    statusAssinatura: 'ativa',
    assinaturaValidaAte,
    valorMensal: defPlano.valorMensal,
    saldoCreditos: creditosIniciais,
    criadoEm: agora,
    atualizadoEm: agora,
  }
  await adapter.salvarEmpresa(empresa)

  let usuarioCriado = false
  try {
    const usuario: UsuarioAutorizadoRemoto = {
      id: usuarioId,
      empresaId,
      email,
      nome: dados.nomeAdmin?.trim() || null,
      papel: 'admin_empresa',
      criadoEm: agora,
      criadoPor: 'auto_cadastro',
    }
    await adapter.criarUsuarioAutorizado(usuario)
    usuarioCriado = true

    if (dados.pacote && dados.pacote.creditos > 0) {
      const recarga: RecargaRemota = {
        id: novoId(),
        empresaId,
        creditos: dados.pacote.creditos,
        valorReais: dados.pacote.precoReais,
        origem: 'cadastro',
        criadoEm: agora,
      }
      await adapter.criarRecarga(recarga)
    }
  } catch (erro) {
    // Compensação best-effort para evitar dados parciais/órfãos.
    if (usuarioCriado) {
      await adapter.removerUsuarioAutorizado(usuarioId).catch(() => {})
    }
    await adapter.removerEmpresa(empresaId).catch(() => {})
    throw erro
  }

  return { empresaId }
}

// Auto-cadastro seguro (SEC-01 + SEC-02): cria a empresa travada no plano Grátis
// com 0 créditos extras. Em produção (Amplify), executa na Lambda segurancaTenant
// derivando o e-mail diretamente do JWT Cognito.
export async function autoCadastrarEmpresaPropria(dados: {
  nomeEmpresa: string
  documento?: string
  emailAdmin: string
  nomeAdmin?: string
}): Promise<ResultadoNovaEmpresa> {
  const nomeEmpresa = dados.nomeEmpresa.trim()
  if (!nomeEmpresa) throw new Error('Informe o nome da empresa.')

  const adapter = await getCloudAdapter()
  if (!adapter) throw new Error('Nuvem não disponível.')

  if (adapter.autoCadastrarEmpresa) {
    const res = await adapter.autoCadastrarEmpresa({
      nomeEmpresa,
      documento: dados.documento?.trim() || null,
      nomeAdmin: dados.nomeAdmin?.trim() || null,
    })
    return { empresaId: res.empresaId }
  }

  // Fallback para DynamoDB Local (simulação em desenvolvimento).
  return criarEmpresaComRecarga({
    nomeEmpresa,
    documento: dados.documento,
    emailAdmin: dados.emailAdmin,
    nomeAdmin: dados.nomeAdmin,
    plano: 'gratis',
    assinaturaValidaAte: null,
    pacote: null,
  })
}

// Atualiza plano, status e validade da assinatura de uma empresa (Backoffice — US-02).
export async function atualizarAssinaturaEmpresa(params: {
  empresaId: string
  plano: PlanoEmpresa
  statusAssinatura: StatusAssinatura
  assinaturaValidaAte?: string | null
  valorMensal?: number
}): Promise<EmpresaRemota> {
  const validade = params.assinaturaValidaAte?.trim() || null
  if (validade && !/^\d{4}-\d{2}-\d{2}$/.test(validade)) {
    throw new Error('Data de validade inválida. Use o formato AAAA-MM-DD.')
  }

  const adapter = await getCloudAdapter()
  if (!adapter) throw new Error('Nuvem não disponível.')

  const empresa = await adapter.obterEmpresa(params.empresaId)
  if (!empresa) throw new Error('Empresa não encontrada.')

  const valorMensal =
    params.valorMensal !== undefined ? params.valorMensal : PLANOS[params.plano].valorMensal
  if (!Number.isFinite(valorMensal) || valorMensal < 0) {
    throw new Error('Valor mensal inválido.')
  }

  const atualizada: EmpresaRemota = {
    ...empresa,
    plano: params.plano,
    statusAssinatura: params.plano === 'gratis' ? 'ativa' : params.statusAssinatura,
    assinaturaValidaAte: params.plano === 'gratis' ? null : validade,
    valorMensal,
    atualizadoEm: new Date().toISOString(),
  }
  await adapter.salvarEmpresa(atualizada)
  return atualizada
}

// Renova manualmente a assinatura da empresa (+30 dias ou +12 meses), reativando
// o status e registrando o histórico financeiro na tabela auditável de recargas.
export async function renovarAssinaturaEmpresa(params: {
  empresaId: string
  dias: 30 | 365
  plano?: PlanoEmpresa
}): Promise<{ novaValidade: string; valorRegistrado: number }> {
  const adapter = await getCloudAdapter()
  if (!adapter) throw new Error('Nuvem não disponível.')

  const empresa = await adapter.obterEmpresa(params.empresaId)
  if (!empresa) throw new Error('Empresa não encontrada.')

  const planoAlvo = params.plano ?? normalizarPlanoEmpresa(empresa)
  if (planoAlvo === 'gratis') {
    throw new Error('O plano Grátis não requer renovação. Altere para Essencial ou Profissional.')
  }

  const valorMensal = PLANOS[planoAlvo].valorMensal
  // Plano anual oferece 2 meses grátis (10x mensalidade).
  const valorRegistrado =
    params.dias === 365 ? Number((valorMensal * 10).toFixed(2)) : valorMensal
  const novaValidade = calcularNovaValidadeAssinatura(empresa.assinaturaValidaAte, params.dias)
  const agora = new Date().toISOString()

  await adapter.salvarEmpresa({
    ...empresa,
    plano: planoAlvo,
    statusAssinatura: 'ativa',
    assinaturaValidaAte: novaValidade,
    valorMensal,
    atualizadoEm: agora,
  })

  await adapter.criarRecarga({
    id: novoId(),
    empresaId: params.empresaId,
    creditos: 0,
    valorReais: valorRegistrado,
    origem: params.dias === 365 ? 'assinatura_anual' : 'assinatura_mensal',
    criadoEm: agora,
  })

  return { novaValidade, valorRegistrado }
}

// Adiciona créditos a uma empresa existente (recarga pelo backoffice).
export async function recarregarCreditos(params: {
  empresaId: string
  creditos: number
  valorReais: number
  origem?: string
}): Promise<void> {
  if (!Number.isInteger(params.creditos) || params.creditos <= 0) {
    throw new Error('Informe uma quantidade inteira positiva de créditos.')
  }
  if (!Number.isFinite(params.valorReais) || params.valorReais < 0) {
    throw new Error('Valor em reais inválido.')
  }

  const adapter = await getCloudAdapter()
  if (!adapter) throw new Error('Nuvem não disponível.')

  const empresa = await adapter.obterEmpresa(params.empresaId)
  if (!empresa) throw new Error('Empresa não encontrada.')

  const agora = new Date().toISOString()
  await adapter.salvarEmpresa({
    ...empresa,
    saldoCreditos: empresa.saldoCreditos + params.creditos,
    atualizadoEm: agora,
  })
  const recarga: RecargaRemota = {
    id: novoId(),
    empresaId: params.empresaId,
    creditos: params.creditos,
    valorReais: params.valorReais,
    origem: params.origem ?? 'backoffice',
    criadoEm: agora,
  }
  await adapter.criarRecarga(recarga)
}

// ---------- Consultas agregadas (backoffice) ----------

export interface EmpresaResumo {
  empresa: EmpresaRemota
  qtdUsuarios: number
  qtdClientes: number
}

export async function listarEmpresasComResumo(): Promise<EmpresaResumo[]> {
  const adapter = await getCloudAdapter()
  if (!adapter) throw new Error('Nuvem não disponível.')
  const [empresas, usuarios, clientes] = await Promise.all([
    adapter.listarEmpresas(),
    adapter.listarUsuariosAutorizados(),
    adapter.listarClientes(),
  ])
  const porEmpresaUsuarios = new Map<string, number>()
  for (const u of usuarios) {
    porEmpresaUsuarios.set(u.empresaId, (porEmpresaUsuarios.get(u.empresaId) ?? 0) + 1)
  }
  const porEmpresaClientes = new Map<string, number>()
  for (const c of clientes) {
    porEmpresaClientes.set(c.empresaId, (porEmpresaClientes.get(c.empresaId) ?? 0) + 1)
  }
  return empresas
    .map((empresa) => ({
      empresa,
      qtdUsuarios: porEmpresaUsuarios.get(empresa.id) ?? 0,
      qtdClientes: porEmpresaClientes.get(empresa.id) ?? 0,
    }))
    .sort((a, b) => a.empresa.nome.localeCompare(b.empresa.nome))
}

// Carrega a empresa (da nuvem/adapter) para o Dexie local, para que a UI
// (ex.: selo de saldo) consiga ler o saldo via consulta reativa.
export async function sincronizarEmpresaParaLocal(empresaId: string): Promise<void> {
  const adapter = await getCloudAdapter()
  if (!adapter) return
  const empresa = await adapter.obterEmpresa(empresaId)
  if (!empresa) return
  await db.empresas.put({
    id: empresa.id,
    nome: empresa.nome,
    documento: empresa.documento ?? undefined,
    documentoBusca: empresa.documentoBusca ?? undefined,
    plano: empresa.plano ?? undefined,
    statusAssinatura: empresa.statusAssinatura ?? undefined,
    assinaturaValidaAte: empresa.assinaturaValidaAte ?? undefined,
    valorMensal: empresa.valorMensal ?? undefined,
    saldoCreditos: empresa.saldoCreditos,
    criadoEm: empresa.criadoEm,
    atualizadoEm: empresa.atualizadoEm,
    syncStatus: 'sincronizado',
  })
}

// Consumos das empresas (base do relatório). Opcionalmente filtra por
// empresaId e por período [inicioISO, fimISO] pela data de criação do consumo.
export async function listarConsumos(filtro?: {
  empresaId?: string
  inicio?: string
  fim?: string
}): Promise<ConsumoCreditoRemoto[]> {
  const adapter = await getCloudAdapter()
  if (!adapter) throw new Error('Nuvem não disponível.')
  let consumos = await adapter.listarConsumos(filtro?.empresaId)
  if (filtro?.inicio) consumos = consumos.filter((c) => c.criadoEm >= filtro.inicio!)
  if (filtro?.fim) consumos = consumos.filter((c) => c.criadoEm <= filtro.fim!)
  return consumos
}

// Lista as recargas e histórico de assinaturas de uma empresa na nuvem.
export async function listarRecargas(empresaId?: string): Promise<RecargaRemota[]> {
  const adapter = await getCloudAdapter()
  if (!adapter) throw new Error('Nuvem não disponível.')
  const itens = await adapter.listarRecargas(empresaId)
  return empresaId ? itens.filter((r) => r.empresaId === empresaId) : itens
}
