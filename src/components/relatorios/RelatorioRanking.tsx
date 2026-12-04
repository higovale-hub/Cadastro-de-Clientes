import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icone } from '../Icones'
import { BotoesExportacao } from './BotoesExportacao'
import { todayISO } from '../../domain/dates'
import { formatBRL } from '../../domain/money'
import {
  calcularRankingClientes,
  rotuloClassificacaoCliente,
  type BaseDadosRelatorios,
  type ClassificacaoCliente,
  type OrdenacaoRankingClientes,
} from '../../domain/relatorios'
import type { DadosExportacaoRelatorio } from '../../domain/exportacaoRelatorios'

export interface RelatorioRankingProps {
  base: BaseDadosRelatorios
  hojeISO?: string
  onToast: (msg: string) => void
}

const FILTROS: Array<{ id: 'todos' | ClassificacaoCliente; rotulo: string }> = [
  { id: 'todos', rotulo: 'Todos' },
  { id: 'bom_pagador', rotulo: 'Bom Pagador' },
  { id: 'atencao', rotulo: 'Atenção' },
  { id: 'risco', rotulo: 'Risco' },
]

export function RelatorioRanking({ base, hojeISO = todayISO(), onToast }: RelatorioRankingProps) {
  const navigate = useNavigate()
  const [filtro, setFiltro] = useState<'todos' | ClassificacaoCliente>('todos')
  const [ordenacao, setOrdenacao] = useState<OrdenacaoRankingClientes>('volume_pago')

  const relatorio = useMemo(
    () =>
      calcularRankingClientes(base, hojeISO, {
        filtroClassificacao: filtro,
        ordenacao,
      }),
    [base, hojeISO, filtro, ordenacao],
  )

  function montarDadosExportacao(): DadosExportacaoRelatorio {
    return {
      nomeBase: `ranking_clientes_${hojeISO}`,
      nomeAba: 'Ranking Clientes',
      metadados: [
        ['Relatorio', 'Ranking de Clientes (Bons Pagadores vs Risco)'],
        ['Filtro', filtro === 'todos' ? 'Todos' : rotuloClassificacaoCliente(filtro)],
        ['Total de clientes', String(relatorio.totalClientes)],
      ],
      cabecalhos: [
        'Cliente',
        'Classificacao',
        'Pontualidade (%)',
        'Total pago (R$)',
        'Total em aberto (R$)',
        'Total vencido (R$)',
        'Parcelas pagas no prazo',
        'Parcelas vencidas atuais',
      ],
      linhas: relatorio.itens.map((item) => [
        item.clienteNome,
        rotuloClassificacaoCliente(item.classificacao),
        item.percentualPontualidade !== null ? `${item.percentualPontualidade}%` : 'Sem histórico',
        item.totalPago,
        item.totalEmAberto,
        item.totalVencido,
        item.parcelasPagasNoPrazo,
        item.parcelasVencidasAtuais,
      ]),
    }
  }

  return (
    <section aria-label="Relatório de Ranking de Clientes">
      <div className="relatorio-topo">
        <div>
          <h2 className="relatorio-topo-titulo">Ranking de Clientes (Bons Pagadores vs. Risco)</h2>
          <div className="relatorio-topo-sub">
            Classificação por volume pago, pontualidade e atrasos em aberto
          </div>
        </div>
        <BotoesExportacao
          montarDados={montarDadosExportacao}
          desabilitado={relatorio.itens.length === 0}
          onSucesso={onToast}
          onErro={onToast}
        />
      </div>

      <div className="relatorio-kpis">
        <div className="kpi-card">
          <div className="kpi-rotulo">Bons pagadores</div>
          <div className="kpi-valor kpi-valor-sucesso">{relatorio.qtdBonsPagadores}</div>
          <div className="kpi-detalhe">Pontualidade &gt;= 80% e sem atrasos</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-rotulo">Atenção</div>
          <div className="kpi-valor kpi-valor-alerta">{relatorio.qtdAtencao}</div>
          <div className="kpi-detalhe">Histórico parcial ou atraso leve</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-rotulo">Risco</div>
          <div className="kpi-valor kpi-valor-erro">{relatorio.qtdRisco}</div>
          <div className="kpi-detalhe">Atraso &gt; 15d ou pontualidade &lt; 50%</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-rotulo">Volume total pago</div>
          <div className="kpi-valor">{formatBRL(relatorio.volumeTotalPago)}</div>
          <div className="kpi-detalhe">{relatorio.totalClientes} cliente(s) na base</div>
        </div>
      </div>

      <div className="card nao-imprimir">
        <div className="relatorio-chips" role="group" aria-label="Filtrar por classificação">
          {FILTROS.map((f) => (
            <button
              key={f.id}
              type="button"
              className={`chip-filtro ${filtro === f.id ? 'chip-filtro-ativo' : ''}`}
              onClick={() => setFiltro(f.id)}
            >
              {f.rotulo}
            </button>
          ))}
        </div>

        <div className="form-group form-group-compacto">
          <label htmlFor="ranking-ordenacao">Ordenar por</label>
          <select
            id="ranking-ordenacao"
            value={ordenacao}
            onChange={(e) => setOrdenacao(e.target.value as OrdenacaoRankingClientes)}
          >
            <option value="volume_pago">Maior volume pago</option>
            <option value="pontualidade">Maior pontualidade (%)</option>
            <option value="valor_vencido">Maior valor vencido</option>
            <option value="nome">Ordem alfabética (A–Z)</option>
          </select>
        </div>
      </div>

      {relatorio.itens.length === 0 ? (
        <div className="card relatorio-vazio">
          <Icone nome="usuarios" size={28} />
          <div className="relatorio-vazio-titulo">Nenhum cliente encontrado neste filtro</div>
          <div className="relatorio-vazio-desc">
            Ajuste o filtro de classificação ou cadastre clientes e dívidas para acompanhar o
            ranking.
          </div>
        </div>
      ) : (
        <div className="card">
          <div className="relatorio-tabela-wrap">
            <table className="relatorio-tabela">
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>Classificação</th>
                  <th className="col-num">Pontualidade</th>
                  <th className="col-num">Total pago</th>
                  <th className="col-num">Vencido</th>
                </tr>
              </thead>
              <tbody>
                {relatorio.itens.map((item) => (
                  <tr key={item.clienteId}>
                    <td>
                      <button
                        type="button"
                        className="link-cliente-inline"
                        onClick={() => navigate(`/clientes/${item.clienteId}`)}
                      >
                        {item.clienteNome}
                      </button>
                      <div className="detalhe">
                        {item.parcelasPagas} paga(s) · Em aberto {formatBRL(item.totalEmAberto)}
                      </div>
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          item.classificacao === 'bom_pagador'
                            ? 'badge-quitada'
                            : item.classificacao === 'risco'
                              ? 'badge-vencida'
                              : 'badge-vencer'
                        }`}
                      >
                        {rotuloClassificacaoCliente(item.classificacao)}
                      </span>
                    </td>
                    <td className="col-num">
                      {item.percentualPontualidade !== null
                        ? `${item.percentualPontualidade.toLocaleString('pt-BR')}%`
                        : 'Sem histórico'}
                    </td>
                    <td className="col-num">
                      <strong>{formatBRL(item.totalPago)}</strong>
                    </td>
                    <td className="col-num">
                      <span className={item.totalVencido > 0 ? 'texto-erro' : 'detalhe'}>
                        {formatBRL(item.totalVencido)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  )
}
