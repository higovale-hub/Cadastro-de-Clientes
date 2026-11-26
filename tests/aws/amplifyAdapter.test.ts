import { describe, it, expect, vi, beforeEach } from 'vitest'
import { AmplifyAdapter } from '../../src/aws/adapters/amplifyAdapter'

const mockModels = {
  Cliente: { list: vi.fn(), update: vi.fn(), create: vi.fn() },
  Divida: { list: vi.fn(), update: vi.fn(), create: vi.fn() },
  Parcela: { list: vi.fn(), update: vi.fn(), create: vi.fn(), delete: vi.fn() },
  Pagamento: { list: vi.fn(), create: vi.fn() },
  Empresa: { get: vi.fn(), list: vi.fn(), update: vi.fn(), create: vi.fn(), delete: vi.fn() },
  Recarga: { list: vi.fn(), create: vi.fn() },
  ConsumoCredito: { list: vi.fn(), create: vi.fn() },
  UsuarioAutorizado: { list: vi.fn(), create: vi.fn(), delete: vi.fn() },
}

vi.mock('../../src/aws/client', () => ({
  getDataClient: () => ({ models: mockModels }),
}))

describe('AmplifyAdapter', () => {
  let adapter: AmplifyAdapter

  beforeEach(() => {
    adapter = new AmplifyAdapter()
    for (const model of Object.values(mockModels)) {
      for (const fn of Object.values(model)) {
        fn.mockReset()
      }
    }
  })

  it('lança erro descritivo quando update e fallback create falham em salvarCliente', async () => {
    mockModels.Cliente.update.mockResolvedValue({
      data: null,
      errors: [{ message: 'Item não encontrado' }],
    })
    mockModels.Cliente.create.mockResolvedValue({
      data: null,
      errors: [{ message: 'Acesso negado no AppSync' }],
    })

    await expect(
      adapter.salvarCliente({
        id: 'c1',
        empresaId: 'e1',
        nomeCompleto: 'Maria',
        nomeBusca: 'maria',
        telefone: '11999990000',
        criadoEm: '2026-01-01T00:00:00Z',
        atualizadoEm: '2026-01-01T00:00:00Z',
      }),
    ).rejects.toThrow(/Falha ao salvar cliente: Acesso negado no AppSync/)
  })

  it('valida erros em criarPagamento e trata ConditionalCheckFailed como idempotente', async () => {
    const pagamento = {
      id: 'pg1',
      empresaId: 'e1',
      parcelaId: 'p1',
      dividaId: 'd1',
      clienteId: 'c1',
      valorPago: 50,
      dataPagamento: '2026-01-02T00:00:00Z',
    }

    // Erro real deve lançar exceção (sem falha silenciosa).
    mockModels.Pagamento.create.mockResolvedValueOnce({
      data: null,
      errors: [{ message: 'Erro interno do servidor', errorType: 'InternalFailure' }],
    })
    await expect(adapter.criarPagamento(pagamento)).rejects.toThrow(/Erro interno do servidor/)

    // ConditionalCheckFailed indica que o registro já existe: sucesso idempotente.
    mockModels.Pagamento.create.mockResolvedValueOnce({
      data: null,
      errors: [{ message: 'The conditional request failed', errorType: 'DynamoDB:ConditionalCheckFailedException' }],
    })
    await expect(adapter.criarPagamento(pagamento)).resolves.toBeUndefined()
  })

  it('buscarUsuarioPorEmail percorre múltiplas páginas via nextToken até encontrar', async () => {
    mockModels.UsuarioAutorizado.list
      .mockResolvedValueOnce({ data: [], nextToken: 'tok-2' })
      .mockResolvedValueOnce({
        data: [
          {
            id: 'u1',
            empresaId: 'e1',
            email: 'operador@loja.com',
            nome: 'João',
            papel: 'operador',
            criadoEm: '2026-01-01T00:00:00Z',
            criadoPor: 'admin@loja.com',
          },
        ],
        nextToken: null,
      })

    const encontrado = await adapter.buscarUsuarioPorEmail('  OPERADOR@LOJA.COM ')
    expect(encontrado).toMatchObject({
      id: 'u1',
      empresaId: 'e1',
      email: 'operador@loja.com',
      papel: 'operador',
    })
    expect(mockModels.UsuarioAutorizado.list).toHaveBeenCalledTimes(2)
    expect(mockModels.UsuarioAutorizado.list).toHaveBeenNthCalledWith(1, {
      filter: { email: { eq: 'operador@loja.com' } },
      nextToken: undefined,
    })
    expect(mockModels.UsuarioAutorizado.list).toHaveBeenNthCalledWith(2, {
      filter: { email: { eq: 'operador@loja.com' } },
      nextToken: 'tok-2',
    })
  })

  it('listarClientes repassa filtro de empresaId e concatena páginas', async () => {
    mockModels.Cliente.list
      .mockResolvedValueOnce({
        data: [
          {
            id: 'c1',
            empresaId: 'emp-1',
            nomeCompleto: 'Ana',
            nomeBusca: 'ana',
            telefone: '111',
            criadoEm: '2026-01-01T00:00:00Z',
            atualizadoEm: '2026-01-01T00:00:00Z',
          },
        ],
        nextToken: 'p2',
      })
      .mockResolvedValueOnce({
        data: [
          {
            id: 'c2',
            empresaId: 'emp-1',
            nomeCompleto: 'Beto',
            nomeBusca: 'beto',
            telefone: '222',
            criadoEm: '2026-01-02T00:00:00Z',
            atualizadoEm: '2026-01-02T00:00:00Z',
          },
        ],
        nextToken: null,
      })

    const res = await adapter.listarClientes('emp-1')
    expect(res).toHaveLength(2)
    expect(mockModels.Cliente.list).toHaveBeenNthCalledWith(1, {
      nextToken: undefined,
      filter: { empresaId: { eq: 'emp-1' } },
    })
  })

  it('obterEmpresa usa get direto e retorna null quando não encontrada', async () => {
    mockModels.Empresa.get.mockResolvedValueOnce({ data: null })
    expect(await adapter.obterEmpresa('inexistente')).toBeNull()

    mockModels.Empresa.get.mockResolvedValueOnce({
      data: {
        id: 'emp-1',
        nome: 'Loja A',
        saldoCreditos: 42,
        criadoEm: '2026-01-01T00:00:00Z',
        atualizadoEm: '2026-01-01T00:00:00Z',
      },
    })
    const emp = await adapter.obterEmpresa('emp-1')
    expect(emp).toMatchObject({ id: 'emp-1', nome: 'Loja A', saldoCreditos: 42 })
  })

  it('deletarParcela propaga erros reais e aceita remoção idempotente', async () => {
    mockModels.Parcela.delete.mockResolvedValueOnce({ data: { id: 'p1' } })
    await expect(adapter.deletarParcela('p1')).resolves.toBeUndefined()

    mockModels.Parcela.delete.mockResolvedValueOnce({
      data: null,
      errors: [{ message: 'Sem permissão' }],
    })
    await expect(adapter.deletarParcela('p2')).rejects.toThrow(/Sem permissão/)
  })
})
