import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from 'react'
import { EMAIL_ADMIN_MESTRE, normalizarEmail } from './constants'
import { cancelarSyncAgendado, iniciarSyncAutomatico, sincronizar } from './sync'
import { getAuthProvider, authMode } from './authProvider'
import { getCloudAdapter, nuvemAtiva } from './adapters'
import { definirEmpresaAtiva, garantirEmpresaOffline } from '../db/tenant'
import { limparDadosLocais } from '../db/db'
import { sincronizarEmpresaParaLocal } from './empresas'

export type Papel = 'admin_empresa' | 'operador'

// Situações do usuário:
// - 'offline': sem auth/nuvem (app roda sem login).
// - 'carregando': verificando sessão.
// - 'deslogado': precisa fazer login.
// - 'sem_empresa': logado, mas o e-mail ainda não pertence a nenhuma empresa.
//   Nesse estado o usuário pode CRIAR uma empresa (Opção C). Como está
//   autenticado, a escrita na nuvem é permitida.
// - 'autorizado': usuário de uma empresa (ou super-admin acessando o painel de uma empresa).
// - 'super_admin': e-mail mestre (backoffice).
export type SituacaoAuth =
  | 'offline'
  | 'carregando'
  | 'deslogado'
  | 'sem_empresa'
  | 'autorizado'
  | 'super_admin'

export interface EmpresaSimulada {
  id: string
  nome: string
}

const CHAVE_EMPRESA_SIMULADA = 'super-admin-empresa-simulada'

function lerEmpresaSimulada(): EmpresaSimulada | null {
  if (typeof sessionStorage === 'undefined') return null
  try {
    const bruto = sessionStorage.getItem(CHAVE_EMPRESA_SIMULADA)
    if (!bruto) return null
    const parsed = JSON.parse(bruto) as Partial<EmpresaSimulada>
    if (typeof parsed.id === 'string' && typeof parsed.nome === 'string') {
      return { id: parsed.id, nome: parsed.nome }
    }
  } catch {
    // Ignora valor corrompido em sessionStorage.
  }
  return null
}

function salvarEmpresaSimulada(empresa: EmpresaSimulada | null): void {
  if (typeof sessionStorage === 'undefined') return
  if (empresa) sessionStorage.setItem(CHAVE_EMPRESA_SIMULADA, JSON.stringify(empresa))
  else sessionStorage.removeItem(CHAVE_EMPRESA_SIMULADA)
}

function ehContaSuperAdmin(email: string | null): boolean {
  return Boolean(email && normalizarEmail(email) === EMAIL_ADMIN_MESTRE)
}

interface ResultadoAvaliacao {
  tipo: 'super_admin' | 'autorizado' | 'sem_empresa'
  papel: Papel | null
  empresaId: string | null
}

interface AuthContextValor {
  situacao: SituacaoAuth
  email: string | null
  papel: Papel | null
  empresaId: string | null
  ehSuperAdmin: boolean
  ehAdminEmpresa: boolean
  /** Preenchido apenas quando o super-admin (EMAIL_ADMIN_MESTRE) entrou no painel de uma empresa. */
  empresaSimulada: EmpresaSimulada | null
  entrarComGoogle: () => Promise<void>
  sair: () => Promise<void>
  reavaliar: () => Promise<void>
  /** Exclusivo para EMAIL_ADMIN_MESTRE: entra no painel do cliente de uma empresa. */
  entrarNoPainelEmpresa: (empresaId: string, nomeEmpresa: string) => Promise<void>
  /** Exclusivo para EMAIL_ADMIN_MESTRE: sai do painel do cliente e volta ao Backoffice. */
  voltarParaBackoffice: () => Promise<void>
}

const AuthContext = createContext<AuthContextValor | null>(null)

// Avalia o acesso do e-mail:
// - admin mestre => super_admin (vai para o backoffice, podendo alternar para uma empresa).
// - senão, busca o usuário na lista (UsuarioAutorizado) e resolve a empresa.
async function avaliarAcesso(email: string): Promise<ResultadoAvaliacao> {
  const emailNorm = normalizarEmail(email)
  if (emailNorm === EMAIL_ADMIN_MESTRE) {
    return { tipo: 'super_admin', papel: null, empresaId: null }
  }
  try {
    const adapter = await getCloudAdapter()
    if (!adapter) return { tipo: 'sem_empresa', papel: null, empresaId: null }
    const usuario = await adapter.buscarUsuarioPorEmail(emailNorm)
    if (usuario) {
      return {
        tipo: 'autorizado',
        papel: (usuario.papel as Papel) ?? 'operador',
        empresaId: usuario.empresaId,
      }
    }
  } catch {
    // Falha de consulta => trata como sem empresa por segurança.
  }
  return { tipo: 'sem_empresa', papel: null, empresaId: null }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [situacao, setSituacao] = useState<SituacaoAuth>('carregando')
  const [email, setEmail] = useState<string | null>(null)
  const [papel, setPapel] = useState<Papel | null>(null)
  const [empresaId, setEmpresaId] = useState<string | null>(null)
  const [empresaSimulada, setEmpresaSimulada] = useState<EmpresaSimulada | null>(null)

  const reavaliar = useCallback(async () => {
    const provider = getAuthProvider()
    if (!provider) {
      // Modo offline puro: garante empresa local ativa no Dexie.
      const empresaOfflineId = await garantirEmpresaOffline()
      salvarEmpresaSimulada(null)
      setEmpresaSimulada(null)
      setEmpresaId(empresaOfflineId)
      setSituacao('offline')
      return
    }
    try {
      const emailUsuario = await provider.emailAtual()
      if (!emailUsuario) {
        salvarEmpresaSimulada(null)
        setEmpresaSimulada(null)
        setSituacao('deslogado')
        setEmail(null)
        setPapel(null)
        setEmpresaId(null)
        definirEmpresaAtiva(null)
        return
      }
      setEmail(emailUsuario)
      const r = await avaliarAcesso(emailUsuario)

      if (r.tipo === 'super_admin') {
        const simuladaSalva = lerEmpresaSimulada()
        if (simuladaSalva) {
          setEmpresaSimulada(simuladaSalva)
          setPapel('admin_empresa')
          setEmpresaId(simuladaSalva.id)
          definirEmpresaAtiva(simuladaSalva.id)
          setSituacao('autorizado')
          await sincronizarEmpresaParaLocal(simuladaSalva.id)
          if (nuvemAtiva()) void sincronizar()
          return
        }
        setEmpresaSimulada(null)
        setPapel(null)
        setEmpresaId(null)
        definirEmpresaAtiva(null)
        setSituacao('super_admin')
        return
      }

      // Garante que contas não super-admin nunca carreguem estado de simulação.
      salvarEmpresaSimulada(null)
      setEmpresaSimulada(null)

      if (r.tipo === 'autorizado') {
        setPapel(r.papel)
        setEmpresaId(r.empresaId)
        definirEmpresaAtiva(r.empresaId)
        setSituacao('autorizado')
        // Carrega a empresa (saldo) para o Dexie local, para a UI mostrar.
        if (r.empresaId) await sincronizarEmpresaParaLocal(r.empresaId)
        if (nuvemAtiva()) void sincronizar()
        return
      }

      setPapel(null)
      setEmpresaId(null)
      definirEmpresaAtiva(null)
      setSituacao('sem_empresa')
    } catch {
      salvarEmpresaSimulada(null)
      setEmpresaSimulada(null)
      setSituacao('deslogado')
      setEmail(null)
      setPapel(null)
      setEmpresaId(null)
      definirEmpresaAtiva(null)
    }
  }, [])

  useEffect(() => {
    iniciarSyncAutomatico()
    void reavaliar()
    const provider = getAuthProvider()
    if (!provider) return
    const cancelar = provider.aoMudar(() => void reavaliar())
    return cancelar
  }, [reavaliar])

  const entrarComGoogle = useCallback(async () => {
    const provider = getAuthProvider()
    if (provider) await provider.entrar()
  }, [])

  const sair = useCallback(async () => {
    cancelarSyncAgendado()
    salvarEmpresaSimulada(null)
    const provider = getAuthProvider()
    if (provider) await provider.sair()
    definirEmpresaAtiva(null)
    // Limpa o IndexedDB local para não vazar dados entre empresas no mesmo navegador.
    await limparDadosLocais().catch(() => {})
    setSituacao(authMode() === 'off' ? 'offline' : 'deslogado')
    setEmail(null)
    setPapel(null)
    setEmpresaId(null)
    setEmpresaSimulada(null)
  }, [])

  // Exclusivo para EMAIL_ADMIN_MESTRE: acessa o painel de uma empresa pelo Backoffice.
  const entrarNoPainelEmpresa = useCallback(
    async (idEmpresa: string, nomeEmpresa: string) => {
      if (!ehContaSuperAdmin(email)) {
        throw new Error('Acesso permitido somente à conta administradora mestre.')
      }
      cancelarSyncAgendado()
      // Limpa dados locais da empresa anterior antes de abrir outra empresa.
      await limparDadosLocais().catch(() => {})

      const destino: EmpresaSimulada = { id: idEmpresa, nome: nomeEmpresa }
      salvarEmpresaSimulada(destino)
      definirEmpresaAtiva(idEmpresa)
      await sincronizarEmpresaParaLocal(idEmpresa)
      if (nuvemAtiva()) await sincronizar()

      setEmpresaSimulada(destino)
      setEmpresaId(idEmpresa)
      setPapel('admin_empresa')
      setSituacao('autorizado')
    },
    [email],
  )

  // Exclusivo para EMAIL_ADMIN_MESTRE: retorna do painel da empresa para o Backoffice.
  const voltarParaBackoffice = useCallback(async () => {
    if (!ehContaSuperAdmin(email)) {
      throw new Error('Acesso permitido somente à conta administradora mestre.')
    }
    cancelarSyncAgendado()
    // Envia alterações pendentes antes de sair do painel da empresa (best-effort).
    if (nuvemAtiva()) await sincronizar().catch(() => {})

    salvarEmpresaSimulada(null)
    definirEmpresaAtiva(null)
    await limparDadosLocais().catch(() => {})

    setEmpresaSimulada(null)
    setEmpresaId(null)
    setPapel(null)
    setSituacao('super_admin')
  }, [email])

  const ehSuperAdmin = ehContaSuperAdmin(email)

  const valor: AuthContextValor = {
    situacao,
    email,
    papel,
    empresaId,
    ehSuperAdmin,
    ehAdminEmpresa: papel === 'admin_empresa',
    empresaSimulada: ehSuperAdmin ? empresaSimulada : null,
    entrarComGoogle,
    sair,
    reavaliar,
    entrarNoPainelEmpresa,
    voltarParaBackoffice,
  }

  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValor {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider')
  return ctx
}
