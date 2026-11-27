import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { CadastroLote } from '../../src/pages/CadastroLote'
import { ErroImportacaoLote } from '../../src/domain/lote'

const mockGerarModelo = vi.fn()
const mockDispararDownload = vi.fn()
const mockLerArquivo = vi.fn()
const mockExecutarImportacao = vi.fn()
const mockVerificarConexao = vi.fn()

vi.mock('../../src/aws/auth', () => ({
  useAuth: () => ({
    situacao: 'offline',
    sair: vi.fn(),
    ehSuperAdmin: false,
    empresaSimulada: null,
    voltarParaBackoffice: vi.fn(),
  }),
}))

vi.mock('../../src/domain/planilha', async () => {
  const atual = await vi.importActual<typeof import('../../src/domain/planilha')>(
    '../../src/domain/planilha',
  )
  return {
    ...atual,
    gerarModeloPlanilha: (...args: unknown[]) => mockGerarModelo(...args),
    dispararDownloadBlob: (...args: unknown[]) => mockDispararDownload(...args),
    lerArquivoPlanilha: (...args: unknown[]) => mockLerArquivo(...args),
  }
})

vi.mock('../../src/db/loteRepo', () => ({
  verificarConexaoParaLote: () => mockVerificarConexao(),
  executarImportacaoLote: (...args: unknown[]) => mockExecutarImportacao(...args),
}))

describe('CadastroLote', () => {
  beforeEach(() => {
    mockGerarModelo
      .mockReset()
      .mockImplementation(async (fmt: string) => ({
        blob: new Blob(['ok']),
        nomeArquivo: `modelo_cadastro_clientes.${fmt}`,
      }))
    mockDispararDownload.mockReset()
    mockLerArquivo.mockReset()
    mockExecutarImportacao.mockReset()
    mockVerificarConexao.mockReset()
  })

  it('permite baixar o modelo de planilha em XLSX, CSV e ODS', async () => {
    const user = userEvent.setup()

    render(
      <MemoryRouter>
        <CadastroLote />
      </MemoryRouter>,
    )

    await user.click(screen.getByRole('button', { name: /Modelo Excel/i }))
    expect(mockGerarModelo).toHaveBeenCalledWith('xlsx')
    expect(mockDispararDownload).toHaveBeenCalledWith(
      expect.any(Blob),
      'modelo_cadastro_clientes.xlsx',
    )

    await user.click(screen.getByRole('button', { name: /Modelo CSV/i }))
    expect(mockGerarModelo).toHaveBeenCalledWith('csv')

    await user.click(screen.getByRole('button', { name: /Modelo LibreOffice/i }))
    expect(mockGerarModelo).toHaveBeenCalledWith('ods')
  })

  it('exibe alerta detalhado quando ocorre erro de conexão ou formato de cabeçalho', async () => {
    const user = userEvent.setup()
    mockVerificarConexao.mockImplementationOnce(() => {
      throw new ErroImportacaoLote('conexao', 'Sem conexão com a internet.')
    })

    render(
      <MemoryRouter>
        <CadastroLote />
      </MemoryRouter>,
    )

    const input = screen.getByLabelText('Selecionar arquivo de planilha')
    const arquivo = new File(['abc'], 'clientes.csv', { type: 'text/csv' })
    await user.upload(input, arquivo)

    expect(await screen.findByRole('alert')).toHaveTextContent(/Erro de conexão/i)
    expect(screen.getByRole('alert')).toHaveTextContent(/Sem conexão com a internet/i)

    // Agora simula erro de cabeçalho
    mockLerArquivo.mockResolvedValueOnce([['coluna_invalida']])
    mockExecutarImportacao.mockRejectedValueOnce(
      new ErroImportacaoLote('formato_cabecalho', 'Cabeçalho inválido.', [
        'Coluna obrigatória ausente no cabeçalho: "telefone".',
      ]),
    )

    await user.upload(input, arquivo)
    expect(await screen.findByRole('alert')).toHaveTextContent(/Erro de formato de cabeçalho/i)
    expect(screen.getByText(/Coluna obrigatória ausente/i)).toBeInTheDocument()
  })

  it('exibe relatório de sucessos e erros e permite exportar o CSV de erros', async () => {
    const user = userEvent.setup()
    mockLerArquivo.mockResolvedValueOnce([['nome_completo', 'telefone']])
    mockExecutarImportacao.mockResolvedValueOnce({
      totalLinhas: 2,
      totalSucessos: 1,
      totalDividasCriadas: 2,
      totalErros: 1,
      sucessos: [
        { linha: 2, clienteId: 'cli-1', nomeCompleto: 'Maria Silva', qtdDividas: 2 },
      ],
      erros: [
        {
          linha: 3,
          identificacao: 'João Inválido',
          categoria: 'formato_conteudo',
          motivos: ['Telefone inválido (informe DDD + 8 ou 9 dígitos).'],
        },
      ],
      erroConexao: null,
    })

    render(
      <MemoryRouter>
        <CadastroLote />
      </MemoryRouter>,
    )

    const input = screen.getByLabelText('Selecionar arquivo de planilha')
    const arquivo = new File(['dados'], 'lote.xlsx')
    await user.upload(input, arquivo)

    await waitFor(() => {
      expect(screen.getByText('Relatório da importação')).toBeInTheDocument()
    })

    expect(screen.getByText('Maria Silva')).toBeInTheDocument()
    expect(screen.getByText(/2 dívida\(s\) criada\(s\)/i)).toBeInTheDocument()
    expect(screen.getByText(/Linha 3 · João Inválido/i)).toBeInTheDocument()
    expect(screen.getByText(/Telefone inválido/i)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Exportar erros/i }))
    expect(mockDispararDownload).toHaveBeenCalledWith(
      expect.any(Blob),
      'erros_cadastro_em_lote.csv',
    )
  })
})
