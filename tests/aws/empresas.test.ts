import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  atualizarAssinaturaEmpresa,
  criarEmpresaComRecarga,
  recarregarCreditos,
  renovarAssinaturaEmpresa,
  listarConsumos,
  PACOTES,
} from '../../src/aws/empresas'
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

describe('empresas (camada de nuvem)', () => {
  beforeEach(() => {
    mockAdapter = criarMockAdapter()
  })

  it('criarEmpresaComRecarga cria empresa, admin e recarga com e-mail normalizado', async () => {
    const res = await criarEmpresaComRecarga({
      nomeEmpresa: '  Loja Central  ',
      documento: '12.345.678/0001-99',
      emailAdmin: '  Admin@Loja.com ',
      nomeAdmin: 'Carlos',
      pacote: PACOTES[0],
    })

    expect(res.empresaId).toBeTruthy()
    expect(mockAdapter!.salvarEmpresa).toHaveBeenCalledWith(
      expect.objectContaining({
        id: res.empresaId,
        nome: 'Loja Central',
        documentoBusca: '12345678000199',
        saldoCreditos: PACOTES[0].creditos,
      }),
    )
    expect(mockAdapter!.criarUsuarioAutorizado).toHaveBeenCalledWith(
      expect.objectContaining({
        empresaId: res.empresaId,
        email: 'admin@loja.com',
        papel: 'admin_empresa',
      }),
    )
    expect(mockAdapter!.criarRecarga).toHaveBeenCalledWith(
      expect.objectContaining({
        empresaId: res.empresaId,
        creditos: PACOTES[0].creditos,
        origem: 'cadastro',
      }),
    )
  })

  it('faz rollback removendo empresa e usuário caso criarRecarga falhe', async () => {
    vi.mocked(mockAdapter!.criarRecarga).mockRejectedValueOnce(new Error('Falha ao gravar recarga'))

    await expect(
      criarEmpresaComRecarga({
        nomeEmpresa: 'Loja Falha',
        emailAdmin: 'dono@loja.com',
        pacote: PACOTES[0],
      }),
    ).rejects.toThrow('Falha ao gravar recarga')

    expect(mockAdapter!.removerUsuarioAutorizado).toHaveBeenCalledTimes(1)
    expect(mockAdapter!.removerEmpresa).toHaveBeenCalledTimes(1)
  })

  it('rejeita cadastro com e-mail já vinculado ou dados inválidos', async () => {
    await expect(
      criarEmpresaComRecarga({
        nomeEmpresa: '   ',
        emailAdmin: 'a@b.com',
        pacote: PACOTES[0],
      }),
    ).rejects.toThrow(/nome da empresa/i)

    vi.mocked(mockAdapter!.buscarUsuarioPorEmail).mockResolvedValueOnce({
      id: 'u1',
      empresaId: 'e1',
      email: 'ja@existe.com',
      papel: 'operador',
      criadoEm: '2026-01-01T00:00:00Z',
    })

    await expect(
      criarEmpresaComRecarga({
        nomeEmpresa: 'Loja B',
        emailAdmin: 'ja@existe.com',
        pacote: PACOTES[0],
      }),
    ).rejects.toThrow(/já está vinculado/i)
  })

  it('recarregarCreditos consulta empresa via obterEmpresa e soma créditos', async () => {
    vi.mocked(mockAdapter!.obterEmpresa).mockResolvedValueOnce({
      id: 'emp-1',
      nome: 'Loja A',
      saldoCreditos: 15,
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-01T00:00:00Z',
    })

    await recarregarCreditos({
      empresaId: 'emp-1',
      creditos: 100,
      valorReais: 100,
    })

    expect(mockAdapter!.obterEmpresa).toHaveBeenCalledWith('emp-1')
    expect(mockAdapter!.listarEmpresas).not.toHaveBeenCalled()
    expect(mockAdapter!.salvarEmpresa).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'emp-1', saldoCreditos: 115 }),
    )
    expect(mockAdapter!.criarRecarga).toHaveBeenCalledWith(
      expect.objectContaining({ empresaId: 'emp-1', creditos: 100, origem: 'backoffice' }),
    )
  })

  it('recarregarCreditos rejeita créditos inválidos ou empresa inexistente', async () => {
    await expect(
      recarregarCreditos({ empresaId: 'emp-1', creditos: 0, valorReais: 0 }),
    ).rejects.toThrow(/inteira positiva/i)

    vi.mocked(mockAdapter!.obterEmpresa).mockResolvedValueOnce(null)
    await expect(
      recarregarCreditos({ empresaId: 'inexistente', creditos: 50, valorReais: 50 }),
    ).rejects.toThrow(/não encontrada/i)
  })

  it('listarConsumos repassa empresaId e filtra por intervalo de datas', async () => {
    vi.mocked(mockAdapter!.listarConsumos).mockResolvedValueOnce([
      { id: '1', empresaId: 'emp-1', creditos: 1, motivo: 'cliente_cadastrado', criadoEm: '2026-01-05T10:00:00Z' },
      { id: '2', empresaId: 'emp-1', creditos: 1, motivo: 'cliente_cadastrado', criadoEm: '2026-01-15T10:00:00Z' },
      { id: '3', empresaId: 'emp-1', creditos: 1, motivo: 'cliente_cadastrado', criadoEm: '2026-01-25T10:00:00Z' },
    ])

    const filtrados = await listarConsumos({
      empresaId: 'emp-1',
      inicio: '2026-01-10T00:00:00Z',
      fim: '2026-01-20T23:59:59Z',
    })

    expect(mockAdapter!.listarConsumos).toHaveBeenCalledWith('emp-1')
    expect(filtrados.map((c) => c.id)).toEqual(['2'])
  })

  it('atualizarAssinaturaEmpresa altera plano, status e validade da empresa', async () => {
    vi.mocked(mockAdapter!.obterEmpresa).mockResolvedValueOnce({
      id: 'emp-1',
      nome: 'Loja A',
      plano: 'gratis',
      statusAssinatura: 'ativa',
      saldoCreditos: 0,
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-01T00:00:00Z',
    })

    const res = await atualizarAssinaturaEmpresa({
      empresaId: 'emp-1',
      plano: 'profissional',
      statusAssinatura: 'ativa',
      assinaturaValidaAte: '2026-12-31',
    })

    expect(res.plano).toBe('profissional')
    expect(res.valorMensal).toBe(59.9)
    expect(res.assinaturaValidaAte).toBe('2026-12-31')
    expect(mockAdapter!.salvarEmpresa).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'emp-1',
        plano: 'profissional',
        statusAssinatura: 'ativa',
        assinaturaValidaAte: '2026-12-31',
        valorMensal: 59.9,
      }),
    )
  })

  it('renovarAssinaturaEmpresa estende validade, reativa status e grava histórico auditável', async () => {
    vi.mocked(mockAdapter!.obterEmpresa).mockResolvedValueOnce({
      id: 'emp-1',
      nome: 'Loja A',
      plano: 'essencial',
      statusAssinatura: 'suspensa',
      assinaturaValidaAte: '2026-01-01',
      saldoCreditos: 10,
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-01T00:00:00Z',
    })

    const res = await renovarAssinaturaEmpresa({ empresaId: 'emp-1', dias: 30 })

    expect(res.valorRegistrado).toBe(29.9)
    expect(mockAdapter!.salvarEmpresa).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'emp-1',
        plano: 'essencial',
        statusAssinatura: 'ativa',
        assinaturaValidaAte: res.novaValidade,
      }),
    )
    expect(mockAdapter!.criarRecarga).toHaveBeenCalledWith(
      expect.objectContaining({
        empresaId: 'emp-1',
        creditos: 0,
        valorReais: 29.9,
        origem: 'assinatura_mensal',
      }),
    )
  })
})
