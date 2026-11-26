import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  listarUsuariosDaEmpresa,
  autorizarUsuario,
  removerUsuario,
} from '../../src/aws/usuarios'
import type { CloudAdapter } from '../../src/aws/adapters/types'

let mockAdapter: CloudAdapter | null = null

vi.mock('../../src/aws/adapters', () => ({
  getCloudAdapter: async () => mockAdapter,
}))

function criarMockAdapter(): CloudAdapter {
  return {
    nome: 'mock',
    listarClientes: vi.fn().mockResolvedValue([]),
    listarDividas: vi.fn().mockResolvedValue([]),
    listarParcelas: vi.fn().mockResolvedValue([]),
    listarPagamentos: vi.fn().mockResolvedValue([]),
    salvarCliente: vi.fn().mockResolvedValue(undefined),
    salvarDivida: vi.fn().mockResolvedValue(undefined),
    salvarParcela: vi.fn().mockResolvedValue(undefined),
    deletarParcela: vi.fn().mockResolvedValue(undefined),
    criarPagamento: vi.fn().mockResolvedValue(undefined),
    obterEmpresa: vi.fn().mockResolvedValue(null),
    listarEmpresas: vi.fn().mockResolvedValue([]),
    salvarEmpresa: vi.fn().mockResolvedValue(undefined),
    removerEmpresa: vi.fn().mockResolvedValue(undefined),
    listarRecargas: vi.fn().mockResolvedValue([]),
    criarRecarga: vi.fn().mockResolvedValue(undefined),
    listarConsumos: vi.fn().mockResolvedValue([]),
    criarConsumo: vi.fn().mockResolvedValue(undefined),
    listarUsuariosAutorizados: vi.fn().mockResolvedValue([]),
    buscarUsuarioPorEmail: vi.fn().mockResolvedValue(null),
    criarUsuarioAutorizado: vi.fn().mockResolvedValue(undefined),
    removerUsuarioAutorizado: vi.fn().mockResolvedValue(undefined),
  }
}

describe('usuarios (multi-tenant)', () => {
  beforeEach(() => {
    mockAdapter = criarMockAdapter()
  })

  it('listarUsuariosDaEmpresa passa empresaId ao adapter, filtra defensivamente e ordena por e-mail', async () => {
    vi.mocked(mockAdapter!.listarUsuariosAutorizados).mockResolvedValueOnce([
      { id: '1', empresaId: 'emp-1', email: 'zoe@loja.com', papel: 'operador', criadoEm: '2026-01-01T00:00:00Z' },
      { id: '2', empresaId: 'emp-2', email: 'intruso@outra.com', papel: 'operador', criadoEm: '2026-01-01T00:00:00Z' },
      { id: '3', empresaId: 'emp-1', email: 'ana@loja.com', papel: 'admin_empresa', criadoEm: '2026-01-01T00:00:00Z' },
    ])

    const lista = await listarUsuariosDaEmpresa('emp-1')
    expect(mockAdapter!.listarUsuariosAutorizados).toHaveBeenCalledWith('emp-1')
    expect(lista.map((u) => u.email)).toEqual(['ana@loja.com', 'zoe@loja.com'])
  })

  it('autorizarUsuario impede e-mail duplicado globalmente e normaliza caixa', async () => {
    vi.mocked(mockAdapter!.buscarUsuarioPorEmail).mockResolvedValueOnce({
      id: 'u1',
      empresaId: 'emp-outra',
      email: 'dup@gmail.com',
      papel: 'operador',
      criadoEm: '2026-01-01T00:00:00Z',
    })

    await expect(
      autorizarUsuario({ empresaId: 'emp-1', email: 'DUP@GMAIL.COM', papel: 'operador' }),
    ).rejects.toThrow(/já está vinculado/i)

    vi.mocked(mockAdapter!.buscarUsuarioPorEmail).mockResolvedValueOnce(null)
    await autorizarUsuario({
      empresaId: 'emp-1',
      email: ' Novo@Gmail.com ',
      nome: ' Maria ',
      papel: 'operador',
    })
    expect(mockAdapter!.criarUsuarioAutorizado).toHaveBeenCalledWith(
      expect.objectContaining({
        empresaId: 'emp-1',
        email: 'novo@gmail.com',
        nome: 'Maria',
        papel: 'operador',
      }),
    )
  })

  it('removerUsuario delega ao adapter', async () => {
    await removerUsuario('u-123')
    expect(mockAdapter!.removerUsuarioAutorizado).toHaveBeenCalledWith('u-123')
  })
})
