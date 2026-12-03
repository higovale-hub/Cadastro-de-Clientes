import { db } from './db'

// Contexto da empresa ativa (tenant).
//
// Guarda qual empresa o usuário logado pertence. O repositório usa este
// valor para carimbar e filtrar todos os dados de negócio por empresaId.
// É definido pela camada de autenticação após o login e persistido em
// localStorage para sobreviver a recargas de página.

const CHAVE = 'empresa-ativa-id'

// Identificador padrão usado exclusivamente no modo offline puro (sem nuvem/login).
export const EMPRESA_OFFLINE_ID = 'offline-local'
const SALDO_INICIAL_OFFLINE = 999999

let empresaAtivaId: string | null =
  typeof localStorage !== 'undefined' ? localStorage.getItem(CHAVE) : null

export function definirEmpresaAtiva(id: string | null): void {
  empresaAtivaId = id
  if (typeof localStorage === 'undefined') return
  if (id) localStorage.setItem(CHAVE, id)
  else localStorage.removeItem(CHAVE)
}

export function obterEmpresaAtivaId(): string | null {
  return empresaAtivaId
}

// Garante que há uma empresa ativa; lança erro caso contrário.
export function exigirEmpresaAtiva(): string {
  if (!empresaAtivaId) {
    throw new Error('Nenhuma empresa ativa. Faça login novamente.')
  }
  return empresaAtivaId
}

// Bootstrap do modo offline puro (VITE_CLOUD_MODE=off / VITE_AUTH_MODE=off):
// garante que exista uma empresa local ativa no Dexie para que cadastros de
// clientes e dívidas funcionem sem login ou nuvem.
export async function garantirEmpresaOffline(): Promise<string> {
  const id = EMPRESA_OFFLINE_ID
  definirEmpresaAtiva(id)
  const existente = await db.empresas.get(id)
  if (!existente) {
    const agora = new Date().toISOString()
    await db.empresas.put({
      id,
      nome: 'Empresa Local (Offline)',
      plano: 'profissional',
      statusAssinatura: 'ativa',
      valorMensal: 0,
      saldoCreditos: SALDO_INICIAL_OFFLINE,
      criadoEm: agora,
      atualizadoEm: agora,
      syncStatus: 'sincronizado',
    })
  }
  return id
}
