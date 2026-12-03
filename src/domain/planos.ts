import { addDays, parseISODate, todayISO } from './dates'

export type PlanoEmpresa = 'gratis' | 'essencial' | 'profissional'

export type StatusAssinatura = 'ativa' | 'carencia' | 'suspensa'

export interface DefinicaoPlano {
  id: PlanoEmpresa
  nome: string
  descricao: string
  valorMensal: number
  /** null = clientes ilimitados */
  limiteClientes: number | null
  limiteUsuarios: number
  permiteLote: boolean
  permiteRecorrente: boolean
  permiteAutomacaoWhatsapp: boolean
}

export interface EmpresaPlanoInfo {
  plano?: PlanoEmpresa | null
  statusAssinatura?: StatusAssinatura | null
  assinaturaValidaAte?: string | null // YYYY-MM-DD
  valorMensal?: number | null
}

export interface ResultadoPermissao {
  permitido: boolean
  motivo?: string
  codigo?: 'assinatura_suspensa' | 'limite_plano' | 'recurso_plano'
}

export const DIAS_CARENCIA_ASSINATURA = 5

export const PLANOS: Record<PlanoEmpresa, DefinicaoPlano> = {
  gratis: {
    id: 'gratis',
    nome: 'Grátis',
    descricao: 'Até 15 clientes ativos e 1 usuário.',
    valorMensal: 0,
    limiteClientes: 15,
    limiteUsuarios: 1,
    permiteLote: false,
    permiteRecorrente: false,
    permiteAutomacaoWhatsapp: false,
  },
  essencial: {
    id: 'essencial',
    nome: 'Essencial',
    descricao: 'Clientes e dívidas ilimitados, até 3 usuários, cadastro em lote e mensalidades.',
    valorMensal: 29.9,
    limiteClientes: null,
    limiteUsuarios: 3,
    permiteLote: true,
    permiteRecorrente: true,
    permiteAutomacaoWhatsapp: false,
  },
  profissional: {
    id: 'profissional',
    nome: 'Profissional',
    descricao: 'Tudo do Essencial, até 10 usuários e automação de cobrança via WhatsApp.',
    valorMensal: 59.9,
    limiteClientes: null,
    limiteUsuarios: 10,
    permiteLote: true,
    permiteRecorrente: true,
    permiteAutomacaoWhatsapp: true,
  },
}

export const LISTA_PLANOS: DefinicaoPlano[] = [
  PLANOS.gratis,
  PLANOS.essencial,
  PLANOS.profissional,
]

/**
 * Normaliza o plano de uma empresa. Registros legados (criados antes do Modelo B,
 * sem o campo `plano` gravado) são tratados como `essencial` para não bloquear
 * empresas já ativas em produção.
 */
export function normalizarPlanoEmpresa(empresa?: EmpresaPlanoInfo | null): PlanoEmpresa {
  const plano = empresa?.plano
  if (plano === 'gratis' || plano === 'essencial' || plano === 'profissional') {
    return plano
  }
  return 'essencial'
}

export function obterDefinicaoPlano(empresa?: EmpresaPlanoInfo | null): DefinicaoPlano {
  return PLANOS[normalizarPlanoEmpresa(empresa)]
}

function diferencaDiasISO(dataInicialISO: string, dataFinalISO: string): number {
  const a = parseISODate(dataInicialISO)
  const b = parseISODate(dataFinalISO)
  const utcA = Date.UTC(a.year, a.month1 - 1, a.day)
  const utcB = Date.UTC(b.year, b.month1 - 1, b.day)
  return Math.floor((utcB - utcA) / (1000 * 60 * 60 * 24))
}

/**
 * Calcula o status efetivo da assinatura levando em conta bloqueio manual,
 * plano grátis e data de validade com período de carência (DIAS_CARENCIA_ASSINATURA).
 */
export function avaliarStatusAssinatura(
  empresa?: EmpresaPlanoInfo | null,
  hojeISO: string = todayISO(),
): StatusAssinatura {
  if (!empresa) return 'ativa'
  if (empresa.statusAssinatura === 'suspensa') return 'suspensa'

  const plano = normalizarPlanoEmpresa(empresa)
  if (plano === 'gratis') return 'ativa'

  const validaAte = empresa.assinaturaValidaAte
  if (validaAte && /^\d{4}-\d{2}-\d{2}$/.test(validaAte)) {
    if (hojeISO <= validaAte) return 'ativa'
    const diasAtraso = diferencaDiasISO(validaAte, hojeISO)
    if (diasAtraso <= DIAS_CARENCIA_ASSINATURA) return 'carencia'
    return 'suspensa'
  }

  return empresa.statusAssinatura ?? 'ativa'
}

export function podeCadastrarCliente(
  empresa: EmpresaPlanoInfo | null | undefined,
  qtdClientesAtuais: number,
  hojeISO: string = todayISO(),
): ResultadoPermissao {
  const status = avaliarStatusAssinatura(empresa, hojeISO)
  if (status === 'suspensa') {
    return {
      permitido: false,
      codigo: 'assinatura_suspensa',
      motivo:
        'Assinatura suspensa por pendência. Regularize o plano para cadastrar novos clientes (consulta e baixas continuam liberadas).',
    }
  }

  const def = obterDefinicaoPlano(empresa)
  if (def.limiteClientes !== null && qtdClientesAtuais >= def.limiteClientes) {
    return {
      permitido: false,
      codigo: 'limite_plano',
      motivo: `Limite de ${def.limiteClientes} clientes do plano ${def.nome} atingido. Faça upgrade para o plano Essencial ou Profissional para cadastros ilimitados.`,
    }
  }

  return { permitido: true }
}

export function podeCadastrarDivida(
  empresa: EmpresaPlanoInfo | null | undefined,
  hojeISO: string = todayISO(),
  recorrente = false,
): ResultadoPermissao {
  const status = avaliarStatusAssinatura(empresa, hojeISO)
  if (status === 'suspensa') {
    return {
      permitido: false,
      codigo: 'assinatura_suspensa',
      motivo:
        'Assinatura suspensa por pendência. Regularize o plano para cadastrar novas dívidas (consulta e baixas continuam liberadas).',
    }
  }
  const def = obterDefinicaoPlano(empresa)
  if (recorrente && !def.permiteRecorrente) {
    return {
      permitido: false,
      codigo: 'recurso_plano',
      motivo: `Mensalidades recorrentes estão disponíveis nos planos Essencial e Profissional. Faça upgrade para liberar.`,
    }
  }
  return { permitido: true }
}

export function podeUsarCadastroEmLote(
  empresa: EmpresaPlanoInfo | null | undefined,
  hojeISO: string = todayISO(),
): ResultadoPermissao {
  const status = avaliarStatusAssinatura(empresa, hojeISO)
  if (status === 'suspensa') {
    return {
      permitido: false,
      codigo: 'assinatura_suspensa',
      motivo:
        'Assinatura suspensa por pendência. Regularize o plano para usar o cadastro em lote.',
    }
  }

  const def = obterDefinicaoPlano(empresa)
  if (!def.permiteLote) {
    return {
      permitido: false,
      codigo: 'recurso_plano',
      motivo: `O cadastro em lote não está disponível no plano ${def.nome}. Faça upgrade para o plano Essencial ou Profissional para liberar.`,
    }
  }

  return { permitido: true }
}

export function podeAdicionarUsuario(
  empresa: EmpresaPlanoInfo | null | undefined,
  qtdUsuariosAtuais: number,
  hojeISO: string = todayISO(),
): ResultadoPermissao {
  const status = avaliarStatusAssinatura(empresa, hojeISO)
  if (status === 'suspensa') {
    return {
      permitido: false,
      codigo: 'assinatura_suspensa',
      motivo:
        'Assinatura suspensa por pendência. Regularize o plano para autorizar novos usuários.',
    }
  }

  const def = obterDefinicaoPlano(empresa)
  if (qtdUsuariosAtuais >= def.limiteUsuarios) {
    return {
      permitido: false,
      codigo: 'limite_plano',
      motivo: `Limite de ${def.limiteUsuarios} usuário(s) do plano ${def.nome} atingido. Faça upgrade para adicionar mais pessoas.`,
    }
  }

  return { permitido: true }
}

/**
 * Calcula a nova data de validade (YYYY-MM-DD) ao renovar a assinatura por `dias`.
 * Se a validade atual ainda estiver no futuro, soma a partir dela; caso contrário,
 * soma a partir de `hojeISO`.
 */
export function calcularNovaValidadeAssinatura(
  validaAteAtual: string | null | undefined,
  dias: number,
  hojeISO: string = todayISO(),
): string {
  const base =
    validaAteAtual && /^\d{4}-\d{2}-\d{2}$/.test(validaAteAtual) && validaAteAtual > hojeISO
      ? validaAteAtual
      : hojeISO
  return addDays(base, dias)
}

/**
 * Soma o valor mensal (MRR estimado) das empresas com assinatura ativa.
 */
export function calcularMrrEstimado(
  empresas: EmpresaPlanoInfo[],
  hojeISO: string = todayISO(),
): number {
  const total = empresas.reduce((acc, emp) => {
    const status = avaliarStatusAssinatura(emp, hojeISO)
    if (status !== 'ativa') return acc
    const valor = emp.valorMensal ?? obterDefinicaoPlano(emp).valorMensal
    return acc + Math.max(0, valor)
  }, 0)
  return Number(total.toFixed(2))
}
