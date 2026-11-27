import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AuthProvider, useAuth } from '../../src/aws/auth'

let mockEmailAtual: string | null = 'higovale@gmail.com'
let mockUsuarioRemoto: { empresaId: string; papel: 'admin_empresa' | 'operador' } | null = null

const mockLimparDadosLocais = vi.fn().mockResolvedValue(undefined)
const mockDefinirEmpresaAtiva = vi.fn()
const mockSincronizar = vi.fn().mockResolvedValue(undefined)
const mockSincronizarEmpresaParaLocal = vi.fn().mockResolvedValue(undefined)

vi.mock('../../src/aws/authProvider', () => ({
  authMode: () => 'dev',
  getAuthProvider: () => ({
    modo: 'dev',
    emailAtual: async () => mockEmailAtual,
    entrar: vi.fn(),
    sair: vi.fn().mockResolvedValue(undefined),
    aoMudar: () => () => {},
  }),
}))

vi.mock('../../src/aws/adapters', () => ({
  nuvemAtiva: () => true,
  getCloudAdapter: async () => ({
    buscarUsuarioPorEmail: async () => mockUsuarioRemoto,
  }),
}))

vi.mock('../../src/aws/sync', () => ({
  iniciarSyncAutomatico: vi.fn(),
  cancelarSyncAgendado: vi.fn(),
  sincronizar: (...args: unknown[]) => mockSincronizar(...args),
}))

vi.mock('../../src/aws/empresas', () => ({
  sincronizarEmpresaParaLocal: (...args: unknown[]) => mockSincronizarEmpresaParaLocal(...args),
}))

vi.mock('../../src/db/tenant', () => ({
  definirEmpresaAtiva: (...args: unknown[]) => mockDefinirEmpresaAtiva(...args),
  garantirEmpresaOffline: vi.fn().mockResolvedValue('offline-local'),
}))

vi.mock('../../src/db/db', () => ({
  limparDadosLocais: (...args: unknown[]) => mockLimparDadosLocais(...args),
}))

function PainelTeste() {
  const {
    situacao,
    ehSuperAdmin,
    ehAdminEmpresa,
    empresaId,
    empresaSimulada,
    entrarNoPainelEmpresa,
    voltarParaBackoffice,
  } = useAuth()

  return (
    <div>
      <span data-testid="situacao">{situacao}</span>
      <span data-testid="super">{String(ehSuperAdmin)}</span>
      <span data-testid="admin">{String(ehAdminEmpresa)}</span>
      <span data-testid="empresa">{empresaId ?? 'nenhuma'}</span>
      <span data-testid="simulada">{empresaSimulada?.nome ?? 'nenhuma'}</span>
      <button
        type="button"
        onClick={() => {
          void entrarNoPainelEmpresa('emp-1', 'Loja do João').catch(() => {})
        }}
      >
        Entrar empresa
      </button>
      <button
        type="button"
        onClick={() => {
          void voltarParaBackoffice().catch(() => {})
        }}
      >
        Voltar backoffice
      </button>
    </div>
  )
}

describe('AuthProvider — troca entre Backoffice e Painel da Empresa (exclusivo higovale@gmail.com)', () => {
  beforeEach(() => {
    sessionStorage.clear()
    mockEmailAtual = 'higovale@gmail.com'
    mockUsuarioRemoto = null
    mockLimparDadosLocais.mockClear()
    mockDefinirEmpresaAtiva.mockClear()
    mockSincronizar.mockClear()
    mockSincronizarEmpresaParaLocal.mockClear()
  })

  it('permite que higovale@gmail.com entre no painel da empresa e volte ao Backoffice limpando o banco local', async () => {
    const user = userEvent.setup()

    render(
      <AuthProvider>
        <PainelTeste />
      </AuthProvider>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('situacao')).toHaveTextContent('super_admin')
    })
    expect(screen.getByTestId('super')).toHaveTextContent('true')

    // Entra no painel da empresa
    await user.click(screen.getByRole('button', { name: 'Entrar empresa' }))

    await waitFor(() => {
      expect(screen.getByTestId('situacao')).toHaveTextContent('autorizado')
    })
    expect(screen.getByTestId('empresa')).toHaveTextContent('emp-1')
    expect(screen.getByTestId('simulada')).toHaveTextContent('Loja do João')
    expect(screen.getByTestId('admin')).toHaveTextContent('true')
    expect(screen.getByTestId('super')).toHaveTextContent('true')
    expect(mockLimparDadosLocais).toHaveBeenCalledTimes(1)
    expect(mockDefinirEmpresaAtiva).toHaveBeenCalledWith('emp-1')
    expect(mockSincronizarEmpresaParaLocal).toHaveBeenCalledWith('emp-1')

    // Volta para o Backoffice
    await user.click(screen.getByRole('button', { name: 'Voltar backoffice' }))

    await waitFor(() => {
      expect(screen.getByTestId('situacao')).toHaveTextContent('super_admin')
    })
    expect(screen.getByTestId('empresa')).toHaveTextContent('nenhuma')
    expect(screen.getByTestId('simulada')).toHaveTextContent('nenhuma')
    expect(mockLimparDadosLocais).toHaveBeenCalledTimes(2)
    expect(mockDefinirEmpresaAtiva).toHaveBeenLastCalledWith(null)
  })

  it('bloqueia qualquer outra conta de entrar no painel de outra empresa ou voltar ao Backoffice', async () => {
    const user = userEvent.setup()
    mockEmailAtual = 'admin.empresa@gmail.com'
    mockUsuarioRemoto = { empresaId: 'emp-propria', papel: 'admin_empresa' }

    render(
      <AuthProvider>
        <PainelTeste />
      </AuthProvider>,
    )

    await waitFor(() => {
      expect(screen.getByTestId('situacao')).toHaveTextContent('autorizado')
    })
    expect(screen.getByTestId('super')).toHaveTextContent('false')
    expect(screen.getByTestId('empresa')).toHaveTextContent('emp-propria')

    // Tenta invocar os métodos exclusivos: nada muda!
    await user.click(screen.getByRole('button', { name: 'Entrar empresa' }))
    await user.click(screen.getByRole('button', { name: 'Voltar backoffice' }))

    expect(screen.getByTestId('situacao')).toHaveTextContent('autorizado')
    expect(screen.getByTestId('empresa')).toHaveTextContent('emp-propria')
    expect(screen.getByTestId('simulada')).toHaveTextContent('nenhuma')
    expect(mockLimparDadosLocais).not.toHaveBeenCalled()
  })
})
