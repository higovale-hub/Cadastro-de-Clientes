import { useId, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Header } from '../components/Header'
import { Icone } from '../components/Icones'
import { Toast } from '../components/Toast'
import {
  ErroImportacaoLote,
  gerarCsvErrosLote,
  ROTULO_CATEGORIA_ERRO,
  type CategoriaErroLote,
} from '../domain/lote'
import {
  dispararDownloadBlob,
  EXTENSOES_ACEITAS,
  gerarModeloPlanilha,
  lerArquivoPlanilha,
  type FormatoModeloPlanilha,
} from '../domain/planilha'
import {
  executarImportacaoLote,
  verificarConexaoParaLote,
  type RelatorioImportacaoLote,
} from '../db/loteRepo'

interface ErroGeralLote {
  categoria: CategoriaErroLote
  mensagem: string
  detalhes: string[]
}

export function CadastroLote() {
  const navigate = useNavigate()
  const inputId = useId()
  const inputRef = useRef<HTMLInputElement>(null)

  const [baixandoFormato, setBaixandoFormato] = useState<FormatoModeloPlanilha | null>(null)
  const [processando, setProcessando] = useState(false)
  const [arrastando, setArrastando] = useState(false)
  const [nomeArquivoAtual, setNomeArquivoAtual] = useState<string | null>(null)
  const [erroGeral, setErroGeral] = useState<ErroGeralLote | null>(null)
  const [relatorio, setRelatorio] = useState<RelatorioImportacaoLote | null>(null)
  const [toast, setToast] = useState<string | null>(null)

  async function baixarModelo(formato: FormatoModeloPlanilha) {
    setBaixandoFormato(formato)
    try {
      const { blob, nomeArquivo } = await gerarModeloPlanilha(formato)
      dispararDownloadBlob(blob, nomeArquivo)
      setToast(`Modelo ${formato.toUpperCase()} baixado.`)
    } catch {
      setErroGeral({
        categoria: 'formato_arquivo',
        mensagem: `Não foi possível gerar o modelo no formato ${formato.toUpperCase()}.`,
        detalhes: [],
      })
    } finally {
      setBaixandoFormato(null)
    }
  }

  async function processarArquivo(arquivo: File) {
    setErroGeral(null)
    setRelatorio(null)
    setNomeArquivoAtual(arquivo.name)
    setProcessando(true)

    try {
      verificarConexaoParaLote()
      const matriz = await lerArquivoPlanilha(arquivo)
      const resultado = await executarImportacaoLote(matriz)
      setRelatorio(resultado)
      if (resultado.totalErros === 0) {
        setToast(`${resultado.totalSucessos} cliente(s) importado(s) com sucesso.`)
      } else {
        setToast(
          `Importação concluída: ${resultado.totalSucessos} sucesso(s) e ${resultado.totalErros} erro(s).`,
        )
      }
    } catch (e) {
      if (e instanceof ErroImportacaoLote) {
        setErroGeral({
          categoria: e.categoria,
          mensagem: e.message,
          detalhes: e.detalhes,
        })
      } else {
        setErroGeral({
          categoria: 'formato_arquivo',
          mensagem: e instanceof Error ? e.message : 'Erro inesperado ao processar o arquivo.',
          detalhes: [],
        })
      }
    } finally {
      setProcessando(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  function aoSelecionarArquivo(e: ChangeEvent<HTMLInputElement>) {
    const arquivo = e.target.files?.[0]
    if (arquivo) void processarArquivo(arquivo)
  }

  function aoSoltarArquivo(e: DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setArrastando(false)
    if (processando) return
    const arquivo = e.dataTransfer.files?.[0]
    if (arquivo) void processarArquivo(arquivo)
  }

  function exportarErrosCsv() {
    if (!relatorio || relatorio.erros.length === 0) return
    const csv = gerarCsvErrosLote(relatorio.erros)
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' })
    dispararDownloadBlob(blob, 'erros_cadastro_em_lote.csv')
  }

  return (
    <>
      <Header titulo="Cadastro em lote" mostrarVoltar />
      <div className="container">
        {/* Passo 1: Download do modelo */}
        <div className="card">
          <div className="secao-titulo secao-titulo-topo">1. Baixe o modelo de planilha</div>
          <p className="detalhe espaco-base-md">
            Escolha o formato preferido. O modelo traz todos os campos de cliente e o padrão de
            colunas de dívida (<code>divida_1_*</code>, <code>divida_2_*</code>). Para adicionar
            mais dívidas na mesma linha, crie novas colunas seguindo a numeração (
            <code>divida_3_*</code>, <code>divida_4_*</code>...).
          </p>

          <div className="botoes">
            <button
              type="button"
              className="btn btn-primario btn-bloco"
              onClick={() => void baixarModelo('xlsx')}
              disabled={baixandoFormato !== null}
            >
              <Icone nome="download" size={17} />
              {baixandoFormato === 'xlsx' ? 'Gerando...' : 'Modelo Excel (.xlsx)'}
            </button>
            <button
              type="button"
              className="btn btn-secundario btn-bloco"
              onClick={() => void baixarModelo('csv')}
              disabled={baixandoFormato !== null}
            >
              <Icone nome="download" size={17} />
              {baixandoFormato === 'csv' ? 'Gerando...' : 'Modelo CSV (.csv)'}
            </button>
            <button
              type="button"
              className="btn btn-secundario btn-bloco"
              onClick={() => void baixarModelo('ods')}
              disabled={baixandoFormato !== null}
            >
              <Icone nome="download" size={17} />
              {baixandoFormato === 'ods' ? 'Gerando...' : 'Modelo LibreOffice (.ods)'}
            </button>
          </div>

          <details className="detalhes-modelo">
            <summary>Ver campos e formatos aceitos no cabeçalho</summary>
            <ul className="lista-regras-modelo">
              <li>
                <strong>Cliente:</strong> <code>nome_completo</code> (obrigatório),{' '}
                <code>telefone</code> (obrigatório, DDD + 8 ou 9 dígitos), <code>documento</code>{' '}
                (CPF/CNPJ válido), <code>email</code>, <code>endereco</code>.
              </li>
              <li>
                <strong>Dívidas (bloco repetível por número):</strong>{' '}
                <code>divida_N_descricao</code> (opcional), <code>divida_N_valor_total</code>,{' '}
                <code>divida_N_numero_parcelas</code> (&ge; 1),{' '}
                <code>divida_N_dia_vencimento</code> (1 a 31), <code>divida_N_primeira_data</code>{' '}
                (<code>DD/MM/AAAA</code> ou <code>AAAA-MM-DD</code>).
              </li>
              <li>
                O cadastro em lote está disponível nos planos <strong>Essencial</strong> e{' '}
                <strong>Profissional</strong> e não consome créditos extras.
              </li>
            </ul>
          </details>
        </div>

        {/* Passo 2: Upload da planilha preenchida */}
        <div className="card">
          <div className="secao-titulo secao-titulo-topo">2. Envie a planilha preenchida</div>
          <div
            className={`upload-dropzone${arrastando ? ' upload-dropzone-ativo' : ''}`}
            onDragOver={(e) => {
              e.preventDefault()
              if (!processando) setArrastando(true)
            }}
            onDragLeave={() => setArrastando(false)}
            onDrop={aoSoltarArquivo}
          >
            <div className="card-icone-destaque">
              <Icone nome="upload" size={26} />
            </div>
            <div className="upload-titulo">
              {processando
                ? `Processando "${nomeArquivoAtual}"...`
                : 'Arraste a planilha aqui ou clique para selecionar'}
            </div>
            <div className="detalhe espaco-base-sm">
              Formatos aceitos: {EXTENSOES_ACEITAS.join(', ')}
            </div>
            <input
              ref={inputRef}
              id={inputId}
              type="file"
              accept={EXTENSOES_ACEITAS.join(',')}
              className="upload-input-oculto"
              onChange={aoSelecionarArquivo}
              disabled={processando}
              aria-label="Selecionar arquivo de planilha"
            />
            <label htmlFor={inputId} className="btn btn-primario btn-compacto">
              <Icone nome="planilha" size={16} />
              {processando ? 'Importando...' : 'Selecionar arquivo'}
            </label>
          </div>
        </div>

        {/* Erro estrutural (conexão, formato de arquivo ou formato de cabeçalho) */}
        {erroGeral && (
          <div className="card card-aviso card-aviso-erro" role="alert">
            <Icone nome="alerta" size={20} />
            <div className="card-cabecalho-principal">
              <strong>{ROTULO_CATEGORIA_ERRO[erroGeral.categoria]}</strong>
              <div>{erroGeral.mensagem}</div>
              {erroGeral.detalhes.length > 0 &&
                !(
                  erroGeral.detalhes.length === 1 && erroGeral.detalhes[0] === erroGeral.mensagem
                ) && (
                  <ul className="lista-detalhes-erro">
                    {erroGeral.detalhes.map((d, i) => (
                      <li key={i}>{d}</li>
                    ))}
                  </ul>
                )}
            </div>
          </div>
        )}

        {/* Relatório final */}
        {relatorio && (
          <>
            {relatorio.erroConexao && (
              <div className="card card-aviso card-aviso-erro" role="alert">
                <Icone nome="alerta" size={20} />
                <div>
                  <strong>{ROTULO_CATEGORIA_ERRO.conexao}</strong>
                  <div>{relatorio.erroConexao}</div>
                </div>
              </div>
            )}

            <div className="card">
              <div className="secao-titulo secao-titulo-topo">Relatório da importação</div>
              {nomeArquivoAtual && (
                <div className="detalhe espaco-base-md">Arquivo: {nomeArquivoAtual}</div>
              )}
              <div className="resumo-metricas">
                <div>
                  <div className="detalhe">Linhas lidas</div>
                  <strong className="resumo-metrica-valor">{relatorio.totalLinhas}</strong>
                </div>
                <div>
                  <div className="detalhe">Clientes cadastrados</div>
                  <strong className="resumo-metrica-valor texto-sucesso">
                    {relatorio.totalSucessos}
                  </strong>
                </div>
                <div>
                  <div className="detalhe">Dívidas criadas</div>
                  <strong className="resumo-metrica-valor">{relatorio.totalDividasCriadas}</strong>
                </div>
                <div>
                  <div className="detalhe">Linhas com erro</div>
                  <strong
                    className={`resumo-metrica-valor${relatorio.totalErros > 0 ? ' texto-erro' : ''}`}
                  >
                    {relatorio.totalErros}
                  </strong>
                </div>
              </div>
            </div>

            {relatorio.erros.length > 0 && (
              <>
                <div className="acoes-topo">
                  <div className="secao-titulo">Linhas não inseridas ({relatorio.erros.length})</div>
                  <button
                    type="button"
                    className="btn btn-secundario btn-compacto"
                    onClick={exportarErrosCsv}
                  >
                    <Icone nome="download" size={15} />
                    Exportar erros (CSV)
                  </button>
                </div>

                {relatorio.erros.map((err, idx) => (
                  <div key={`${err.linha}-${idx}`} className="card card-aviso-erro">
                    <div className="card-cabecalho">
                      <div className="card-cabecalho-principal">
                        <strong>
                          Linha {err.linha} · {err.identificacao}
                        </strong>
                      </div>
                      <span className="badge badge-vencida">
                        {ROTULO_CATEGORIA_ERRO[err.categoria]}
                      </span>
                    </div>
                    <ul className="lista-detalhes-erro">
                      {err.motivos.map((m, i) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ul>
                  </div>
                ))}
              </>
            )}

            {relatorio.sucessos.length > 0 && (
              <>
                <div className="secao-titulo">
                  Cadastrados com sucesso ({relatorio.sucessos.length})
                </div>
                {relatorio.sucessos.map((s) => (
                  <div
                    key={s.clienteId}
                    className="lista-item"
                    role="button"
                    tabIndex={0}
                    onClick={() => navigate(`/clientes/${s.clienteId}`)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        navigate(`/clientes/${s.clienteId}`)
                      }
                    }}
                  >
                    <div className="info">
                      <div className="nome">{s.nomeCompleto}</div>
                      <div className="detalhe">
                        Linha {s.linha} ·{' '}
                        {s.qtdDividas === 0
                          ? 'Sem dívidas vinculadas'
                          : `${s.qtdDividas} dívida(s) criada(s)`}
                      </div>
                    </div>
                    <span className="badge badge-quitada">Inserido</span>
                    <Icone nome="avancar" size={18} className="chevron-item" />
                  </div>
                ))}
              </>
            )}
          </>
        )}
      </div>

      {toast && <Toast mensagem={toast} onFechar={() => setToast(null)} />}
    </>
  )
}
