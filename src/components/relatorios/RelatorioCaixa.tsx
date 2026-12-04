import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icone } from '../Icones'
import { BotoesExportacao } from './BotoesExportacao'
import { formatBR, todayISO } from '../../domain/dates'
import { formatBRL } from '../../domain/money'
import {
  calcularRecebimentosRealizados,
  obterAtalhoPeriodoCaixa,
  type AtalhoPeriodoCaixa,
  type BaseDadosRelatorios,
} from '../../domain/relatorios'
import type { DadosExportacaoRelatorio } from '../../domain/exportacaoRelatorios'

export interface RelatorioCaixaProps {
  base: BaseDadosRelatorios
  hojeISO?: string
  onToast: (msg: string) => void
}

const ATALHOS: Array<{ id: AtalhoPeriodoCaixa; rotulo: string }> = [
  { id: 'hoje', rotulo: 'Hoje' },
  { id: 'mes_atual', rotulo: 'Mês atual' },
  { id: 'mes_anterior', rotulo: 'Mês anterior' },
  { id: 'ultimos_30_dias', rotulo: 'Últimos 30 dias' },
]

export function RelatorioCaixa({ base, hojeISO = todayISO(), onToast }: RelatorioCaixaProps) {
  const navigate = useNavigate()
  const inicial = obterAtalhoPeriodoCaixa('mes_atual', hojeISO)
  const [atalhoAtivo, setAtalhoAtivo] = useState<AtalhoPeriodoCaixa | 'personalizado'>('mes_atual')
  const [inicio, setInicio] = useState(inicial.inicioISO)
  const [fim, setFim] = useState(inicial.fimISO)

  function aplicarAtalho(atalho: AtalhoPeriodoCaixa) {
    const p = obterAtalhoPeriodoCaixa(atalho, hojeISO)
    setAtalhoAtivo(atalho)
    setInicio(p.inicioISO)
    setFim(p.fimISO)
  }

  const periodoInvalido = Boolean(inicio && fim && inicio > fim)

  const relatorio = useMemo(() => {
    if (periodoInvalido) return null
    return calcularRecebimentosRealizados(base, inicio, fim)
  }, [base, inicio, fim, periodoInvalido])

  function montarDadosExportacao(): DadosExportacaoRelatorio {
    const itens = relatorio?.itens ?? []
    return {
      nomeBase: `caixa_recebimentos_${inicio}_a_${fim}`,
      nomeAba: 'Caixa do Periodo',
      metadados: [
        ['Relatorio', 'Recebimentos Realizados (Caixa do Periodo)'],
        ['Periodo', `${formatBR(inicio)} a ${formatBR(fim)}`],
        ['Total recebido (R$)', (relatorio?.totalRecebido ?? 0).toFixed(2).replace('.', ',')],
        ['Baixas no prazo (%)', `${relatorio?.percentualNoPrazo ?? 0}%`],
      ],
      cabecalhos: [
        'Data pagamento',
        'Cliente',
        'Divida',
        'Parcela',
        'Vencimento original',
        'Situacao baixa',
        'Valor pago (R$)',
      ],
      linhas: itens.map((item) => [
        formatBR(item.dataPagamentoDia),
        item.clienteNome,
        item.dividaDescricao,
        item.numeroParcela ? `#${item.numeroParcela}` : '-',
        item.vencimentoOriginal ? formatBR(item.vencimentoOriginal) : '-',
        item.situacaoBaixa === 'no_prazo'
          ? 'No prazo'
          : item.situacaoBaixa === 'com_atraso'
            ? `Com atraso (${item.diasAtrasoNaBaixa}d)`
            : 'Sem referência',
        item.valorPago,
      ]),
    }
  }

  return (
    <section aria-label="Relatório de Recebimentos Realizados">
      <div className="relatorio-topo">
        <div>
          <h2 className="relatorio-topo-titulo">Recebimentos Realizados (Caixa do Período)</h2>
          <div className="relatorio-topo-sub">
            Consolidado de pagamentos efetivados e pontualidade das baixas
          </div>
        </div>
        <BotoesExportacao
          montarDados={montarDadosExportacao}
          desabilitado={!relatorio || relatorio.itens.length === 0}
          onSucesso={onToast}
          onErro={onToast}
        />
      </div>

      <div className="card nao-imprimir">
        <div className="relatorio-chips" role="group" aria-label="Atalhos de período">
          {ATALHOS.map((a) => (
            <button
              key={a.id}
              type="button"
              className={`chip-filtro ${atalhoAtivo === a.id ? 'chip-filtro-ativo' : ''}`}
              onClick={() => aplicarAtalho(a.id)}
            >
              {a.rotulo}
            </button>
          ))}
        </div>

        <div className="linha">
          <div className="form-group form-group-compacto">
            <label htmlFor="caixa-inicio">Início</label>
            <input
              id="caixa-inicio"
              type="date"
              value={inicio}
              onChange={(e) => {
                setAtalhoAtivo('personalizado')
                setInicio(e.target.value)
              }}
            />
          </div>
          <div className="form-group form-group-compacto">
            <label htmlFor="caixa-fim">Fim</label>
            <input
              id="caixa-fim"
              type="date"
              value={fim}
              onChange={(e) => {
                setAtalhoAtivo('personalizado')
                setFim(e.target.value)
              }}
            />
          </div>
        </div>

        {periodoInvalido && (
          <div className="form-erro" role="alert">
            A data inicial não pode ser posterior à data final.
          </div>
        )}
      </div>

      {relatorio && (
        <>
          <div className="relatorio-kpis">
            <div className="kpi-card">
              <div className="kpi-rotulo">Total recebido</div>
              <div className="kpi-valor kpi-valor-sucesso">
                {formatBRL(relatorio.totalRecebido)}
              </div>
              <div className="kpi-detalhe">{relatorio.quantidadePagamentos} baixa(s)</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-rotulo">No prazo</div>
              <div className="kpi-valor kpi-valor-sucesso">
                {formatBRL(relatorio.totalNoPrazo)}
              </div>
              <div className="kpi-detalhe">
                {relatorio.quantidadeNoPrazo} baixa(s) ·{' '}
                {relatorio.percentualNoPrazo.toLocaleString('pt-BR')}%
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-rotulo">Com atraso</div>
              <div className="kpi-valor kpi-valor-alerta">
                {formatBRL(relatorio.totalComAtraso)}
              </div>
              <div className="kpi-detalhe">{relatorio.quantidadeComAtraso} baixa(s)</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-rotulo">Ticket médio</div>
              <div className="kpi-valor">{formatBRL(relatorio.ticketMedio)}</div>
              <div className="kpi-detalhe">Por pagamento</div>
            </div>
          </div>

          {relatorio.itens.length === 0 ? (
            <div className="card relatorio-vazio">
              <Icone nome="credito" size={28} />
              <div className="relatorio-vazio-titulo">Nenhum recebimento no período</div>
              <div className="relatorio-vazio-desc">
                Não há baixas registradas entre {formatBR(inicio)} e {formatBR(fim)}.
              </div>
            </div>
          ) : (
            <div className="card">
              <div className="relatorio-tabela-wrap">
                <table className="relatorio-tabela">
                  <thead>
                    <tr>
                      <th>Pagamento</th>
                      <th>Cliente / Dívida</th>
                      <th>Situação</th>
                      <th className="col-num">Valor pago</th>
                    </tr>
                  </thead>
                  <tbody>
                    {relatorio.itens.map((item) => (
                      <tr key={item.pagamentoId}>
                        <td>
                          <div>{formatBR(item.dataPagamentoDia)}</div>
                          {item.vencimentoOriginal && (
                            <div className="detalhe">
                              Venc. {formatBR(item.vencimentoOriginal)}
                            </div>
                          )}
                        </td>
                        <td>
                          <button
                            type="button"
                            className="link-cliente-inline"
                            onClick={() => navigate(`/clientes/${item.clienteId}`)}
                          >
                            {item.clienteNome}
                          </button>
                          <div className="detalhe">
                            {item.dividaDescricao}
                            {item.numeroParcela ? ` · #${item.numeroParcela}` : ''}
                          </div>
                        </td>
                        <td>
                          {item.situacaoBaixa === 'no_prazo' ? (
                            <span className="badge badge-quitada">No prazo</span>
                          ) : item.situacaoBaixa === 'com_atraso' ? (
                            <span className="badge badge-vencer">
                              Com atraso ({item.diasAtrasoNaBaixa}d)
                            </span>
                          ) : (
                            <span className="detalhe">—</span>
                          )}
                        </td>
                        <td className="col-num">
                          <strong>{formatBRL(item.valorPago)}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  )
}
