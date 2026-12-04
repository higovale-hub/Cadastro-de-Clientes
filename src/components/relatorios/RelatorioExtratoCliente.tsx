import { useEffect, useMemo, useState } from 'react'
import { Icone } from '../Icones'
import { BotoesExportacao } from './BotoesExportacao'
import { formatBR, todayISO } from '../../domain/dates'
import { formatBRL } from '../../domain/money'
import { mascararDocumento, mascararTelefone } from '../../domain/mascaras'
import { normalizarTexto } from '../../domain/text'
import { montarExtratoCliente, type BaseDadosRelatorios } from '../../domain/relatorios'
import type { DadosExportacaoRelatorio } from '../../domain/exportacaoRelatorios'
import type { Empresa } from '../../db/types'

export interface RelatorioExtratoClienteProps {
  base: BaseDadosRelatorios
  empresa?: Empresa
  clienteIdInicial?: string | null
  hojeISO?: string
  onToast: (msg: string) => void
}

export function RelatorioExtratoCliente({
  base,
  empresa,
  clienteIdInicial,
  hojeISO = todayISO(),
  onToast,
}: RelatorioExtratoClienteProps) {
  const clientesOrdenados = useMemo(
    () =>
      base.clientes
        .slice()
        .sort((a, b) => a.nomeCompleto.localeCompare(b.nomeCompleto, 'pt-BR')),
    [base.clientes],
  )

  const [buscaCliente, setBuscaCliente] = useState('')
  const [clienteSelecionadoId, setClienteSelecionadoId] = useState<string>(
    () => clienteIdInicial ?? clientesOrdenados[0]?.id ?? '',
  )

  useEffect(() => {
    if (clienteIdInicial && base.clientes.some((c) => c.id === clienteIdInicial)) {
      setClienteSelecionadoId(clienteIdInicial)
      return
    }
    if (!clienteSelecionadoId && clientesOrdenados.length > 0) {
      setClienteSelecionadoId(clientesOrdenados[0].id)
    }
  }, [clienteIdInicial, base.clientes, clientesOrdenados, clienteSelecionadoId])

  const clientesFiltrados = useMemo(() => {
    const termo = normalizarTexto(buscaCliente)
    if (!termo) return clientesOrdenados
    return clientesOrdenados.filter(
      (c) =>
        c.nomeBusca.includes(termo) ||
        (c.documentoBusca && c.documentoBusca.includes(termo)) ||
        c.telefone.includes(buscaCliente.trim()),
    )
  }, [clientesOrdenados, buscaCliente])

  const clienteAtivo = useMemo(
    () => base.clientes.find((c) => c.id === clienteSelecionadoId) ?? null,
    [base.clientes, clienteSelecionadoId],
  )

  const extrato = useMemo(() => {
    if (!clienteAtivo) return null
    return montarExtratoCliente(clienteAtivo, base, hojeISO)
  }, [clienteAtivo, base, hojeISO])

  function montarDadosExportacao(): DadosExportacaoRelatorio {
    const linhas: Array<Array<string | number>> = []
    if (extrato) {
      for (const div of extrato.dividas) {
        for (const p of div.parcelas) {
          linhas.push([
            div.descricao,
            div.recorrente ? 'Recorrente' : 'Parcelada',
            `#${p.numero}`,
            formatBR(p.vencimento),
            p.situacao === 'paga'
              ? 'Paga'
              : p.situacao === 'vencida'
                ? `Vencida (${p.diasAtraso}d)`
                : p.situacao === 'vence_hoje'
                  ? 'Vence hoje'
                  : 'A vencer',
            p.pagoEm ? formatBR(p.pagoEm.slice(0, 10)) : '-',
            p.valor,
          ])
        }
      }
    }

    const slugNome = (clienteAtivo?.nomeBusca || 'cliente').replace(/\s+/g, '_').slice(0, 30)
    return {
      nomeBase: `extrato_${slugNome}_${hojeISO}`,
      nomeAba: 'Extrato Cliente',
      metadados: [
        ['Relatorio', 'Extrato Individual do Cliente'],
        ['Empresa', empresa?.nome ?? 'Controle de Clientes'],
        ['Cliente', clienteAtivo?.nomeCompleto ?? ''],
        ['Telefone', clienteAtivo ? mascararTelefone(clienteAtivo.telefone) : ''],
        ['Data emissao', formatBR(hojeISO)],
        ['Total pago (R$)', (extrato?.totalPago ?? 0).toFixed(2).replace('.', ',')],
        ['Total em aberto (R$)', (extrato?.totalEmAberto ?? 0).toFixed(2).replace('.', ',')],
      ],
      cabecalhos: [
        'Divida / Contrato',
        'Modalidade',
        'Parcela',
        'Vencimento',
        'Situacao',
        'Pago em',
        'Valor (R$)',
      ],
      linhas,
    }
  }

  function imprimirPdf() {
    if (!extrato) return
    window.print()
  }

  if (clientesOrdenados.length === 0) {
    return (
      <section aria-label="Extrato Individual do Cliente">
        <div className="card relatorio-vazio">
          <Icone nome="usuario" size={28} />
          <div className="relatorio-vazio-titulo">Nenhum cliente cadastrado</div>
          <div className="relatorio-vazio-desc">
            Cadastre clientes e dívidas para gerar o extrato individual pronto para impressão ou
            PDF.
          </div>
        </div>
      </section>
    )
  }

  return (
    <section aria-label="Extrato Individual do Cliente">
      <div className="relatorio-topo nao-imprimir">
        <div>
          <h2 className="relatorio-topo-titulo">Extrato Individual do Cliente</h2>
          <div className="relatorio-topo-sub">
            Demonstrativo completo pronto para impressão ou envio em PDF pelo WhatsApp
          </div>
        </div>
        <div className="relatorio-acoes-export">
          <button
            type="button"
            className="btn btn-primario btn-compacto"
            disabled={!extrato}
            onClick={imprimirPdf}
          >
            <Icone nome="imprimir" size={15} />
            Imprimir / PDF
          </button>
          <BotoesExportacao
            montarDados={montarDadosExportacao}
            desabilitado={!extrato || extrato.dividas.length === 0}
            onSucesso={onToast}
            onErro={onToast}
          />
        </div>
      </div>

      <div className="card nao-imprimir">
        <div className="linha">
          <div className="form-group form-group-compacto">
            <label htmlFor="extrato-busca">Filtrar cliente</label>
            <input
              id="extrato-busca"
              type="text"
              placeholder="Nome, CPF/CNPJ ou telefone..."
              value={buscaCliente}
              onChange={(e) => setBuscaCliente(e.target.value)}
            />
          </div>
          <div className="form-group form-group-compacto">
            <label htmlFor="extrato-select-cliente">Selecionar cliente</label>
            <select
              id="extrato-select-cliente"
              value={clienteSelecionadoId}
              onChange={(e) => setClienteSelecionadoId(e.target.value)}
            >
              {clientesFiltrados.length === 0 ? (
                <option value="">Nenhum cliente encontrado</option>
              ) : (
                clientesFiltrados.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nomeCompleto}
                  </option>
                ))
              )}
            </select>
          </div>
        </div>
      </div>

      {extrato && (
        <div className="extrato-conteudo-imprimivel">
          {/* Cabeçalho oficial exibido apenas na impressão / PDF */}
          <div className="somente-impressao extrato-cabecalho-print">
            <div className="extrato-print-empresa">
              {empresa?.nome ?? 'Controle de Clientes'}
            </div>
            <div className="extrato-print-meta">
              Extrato Financeiro Individual · Emitido em {formatBR(hojeISO)}
              {empresa?.documento ? ` · ${mascararDocumento(empresa.documento)}` : ''}
            </div>
          </div>

          <div className="card">
            <div className="nome-destaque">{extrato.cliente.nomeCompleto}</div>
            <div className="detalhe-linha espaco-topo-sm">
              <Icone nome="telefone" size={15} />
              <span>{mascararTelefone(extrato.cliente.telefone)}</span>
            </div>
            {extrato.cliente.documento && (
              <div className="detalhe-linha">
                <Icone nome="documento" size={15} />
                <span>{mascararDocumento(extrato.cliente.documento)}</span>
              </div>
            )}
            {extrato.cliente.email && (
              <div className="detalhe-linha">
                <Icone nome="mensagem" size={15} />
                <span>{extrato.cliente.email}</span>
              </div>
            )}
            {extrato.cliente.endereco && (
              <div className="detalhe-linha">
                <Icone nome="endereco" size={15} />
                <span>{extrato.cliente.endereco}</span>
              </div>
            )}
          </div>

          <div className="relatorio-kpis">
            <div className="kpi-card">
              <div className="kpi-rotulo">Total lançado</div>
              <div className="kpi-valor">{formatBRL(extrato.totalLancado)}</div>
              <div className="kpi-detalhe">
                {extrato.quantidadeDividasAtivas} ativa(s) · {extrato.quantidadeDividasQuitadas}{' '}
                quitada(s)
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-rotulo">Total pago</div>
              <div className="kpi-valor kpi-valor-sucesso">{formatBRL(extrato.totalPago)}</div>
              <div className="kpi-detalhe">{extrato.quantidadeParcelasPagas} parcela(s) paga(s)</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-rotulo">Em aberto</div>
              <div className="kpi-valor">{formatBRL(extrato.totalEmAberto)}</div>
              <div className="kpi-detalhe">{extrato.quantidadeParcelasAbertas} parcela(s)</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-rotulo">Vencido</div>
              <div className={`kpi-valor ${extrato.totalVencido > 0 ? 'kpi-valor-erro' : ''}`}>
                {formatBRL(extrato.totalVencido)}
              </div>
              <div className="kpi-detalhe">{extrato.quantidadeParcelasVencidas} em atraso</div>
            </div>
          </div>

          <div className="secao-titulo">Detalhamento de dívidas e parcelas</div>
          {extrato.dividas.length === 0 ? (
            <div className="card relatorio-vazio">
              <div className="relatorio-vazio-titulo">Nenhuma dívida registrada para este cliente</div>
            </div>
          ) : (
            extrato.dividas.map((div) => (
              <div key={div.divida.id} className="card">
                <div className="card-cabecalho-central">
                  <div className="card-cabecalho-principal">
                    <div className="divida-titulo-linha">
                      <strong>{div.descricao}</strong>
                      {div.recorrente && <span className="badge badge-recorrente">Recorrente</span>}
                      {div.divida.status === 'quitada' && (
                        <span className="badge badge-quitada">Quitada</span>
                      )}
                    </div>
                    <div className="detalhe">
                      Pago {formatBRL(div.totalPago)} · Em aberto {formatBRL(div.totalEmAberto)}
                    </div>
                  </div>
                  <div className="valor">{formatBRL(div.totalLancado)}</div>
                </div>

                <div className="relatorio-tabela-wrap espaco-topo-sm">
                  <table className="relatorio-tabela">
                    <thead>
                      <tr>
                        <th>Parcela</th>
                        <th>Vencimento</th>
                        <th>Situação</th>
                        <th className="col-num">Valor</th>
                      </tr>
                    </thead>
                    <tbody>
                      {div.parcelas.map((p) => (
                        <tr key={p.id}>
                          <td>#{p.numero}</td>
                          <td>{formatBR(p.vencimento)}</td>
                          <td>
                            {p.situacao === 'paga' ? (
                              <span className="badge badge-quitada">
                                Paga{p.pagoEm ? ` em ${formatBR(p.pagoEm.slice(0, 10))}` : ''}
                              </span>
                            ) : p.situacao === 'vencida' ? (
                              <span className="badge badge-vencida">
                                Vencida ({p.diasAtraso}d)
                              </span>
                            ) : p.situacao === 'vence_hoje' ? (
                              <span className="badge badge-vencer">Vence hoje</span>
                            ) : (
                              <span className="detalhe">A vencer</span>
                            )}
                          </td>
                          <td className="col-num">
                            <strong>{formatBRL(p.valor)}</strong>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
          )}

          {extrato.pagamentos.length > 0 && (
            <>
              <div className="secao-titulo">Histórico de pagamentos recebidos</div>
              <div className="card">
                <div className="relatorio-tabela-wrap">
                  <table className="relatorio-tabela">
                    <thead>
                      <tr>
                        <th>Data</th>
                        <th>Referência</th>
                        <th className="col-num">Valor pago</th>
                      </tr>
                    </thead>
                    <tbody>
                      {extrato.pagamentos.map((pg) => (
                        <tr key={pg.id}>
                          <td>{formatBR(pg.dataPagamentoDia)}</td>
                          <td>
                            {pg.dividaDescricao}
                            {pg.numeroParcela ? ` · Parcela #${pg.numeroParcela}` : ''}
                          </td>
                          <td className="col-num">
                            <strong>{formatBRL(pg.valorPago)}</strong>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  )
}
