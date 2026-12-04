import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icone } from '../Icones'
import { BotoesExportacao } from './BotoesExportacao'
import { formatBR, todayISO } from '../../domain/dates'
import { formatBRL } from '../../domain/money'
import { formatarSeloLembreteEnviado } from '../../domain/lembreteWhatsapp'
import {
  calcularRelatorioInadimplencia,
  type BaseDadosRelatorios,
  type FaixaAtrasoId,
} from '../../domain/relatorios'
import type { DadosExportacaoRelatorio } from '../../domain/exportacaoRelatorios'

export interface RelatorioInadimplenciaProps {
  base: BaseDadosRelatorios
  hojeISO?: string
  onToast: (msg: string) => void
}

export function RelatorioInadimplencia({
  base,
  hojeISO = todayISO(),
  onToast,
}: RelatorioInadimplenciaProps) {
  const navigate = useNavigate()
  const [faixaSelecionada, setFaixaSelecionada] = useState<'todas' | FaixaAtrasoId>('todas')

  const relatorio = useMemo(
    () => calcularRelatorioInadimplencia(base, hojeISO),
    [base, hojeISO],
  )

  const itensFiltrados = useMemo(() => {
    if (faixaSelecionada === 'todas') return relatorio.itens
    return relatorio.itens.filter((item) => item.faixa === faixaSelecionada)
  }, [relatorio.itens, faixaSelecionada])

  function montarDadosExportacao(): DadosExportacaoRelatorio {
    return {
      nomeBase: `inadimplencia_${hojeISO}`,
      nomeAba: 'Inadimplencia',
      metadados: [
        ['Relatorio', 'Inadimplencia por Faixa de Atraso (Aging)'],
        ['Data base', formatBR(hojeISO)],
        ['Total vencido (R$)', relatorio.totalVencido.toFixed(2).replace('.', ',')],
        ['Taxa de inadimplencia (%)', `${relatorio.taxaInadimplencia}%`],
      ],
      cabecalhos: [
        'Cliente',
        'Telefone',
        'Divida',
        'Parcela',
        'Vencimento',
        'Dias em atraso',
        'Faixa',
        'Valor (R$)',
        'Ultimo lembrete WhatsApp',
      ],
      linhas: itensFiltrados.map((item) => [
        item.clienteNome,
        item.clienteTelefone,
        item.dividaDescricao,
        `#${item.numeroParcela}`,
        formatBR(item.vencimento),
        item.diasAtraso,
        item.faixa,
        item.valor,
        item.ultimoLembreteEm ? formatarSeloLembreteEnviado(item.ultimoLembreteEm) : 'Sem envio',
      ]),
    }
  }

  return (
    <section aria-label="Relatório de Inadimplência">
      <div className="relatorio-topo">
        <div>
          <h2 className="relatorio-topo-titulo">Inadimplência por Faixa de Atraso (Aging)</h2>
          <div className="relatorio-topo-sub">
            Parcelas em aberto vencidas antes de {formatBR(hojeISO)}
          </div>
        </div>
        <BotoesExportacao
          montarDados={montarDadosExportacao}
          desabilitado={itensFiltrados.length === 0}
          onSucesso={onToast}
          onErro={onToast}
        />
      </div>

      <div className="relatorio-kpis">
        <div className="kpi-card">
          <div className="kpi-rotulo">Total vencido</div>
          <div className="kpi-valor kpi-valor-erro">{formatBRL(relatorio.totalVencido)}</div>
          <div className="kpi-detalhe">{relatorio.quantidadeParcelasVencidas} parcela(s)</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-rotulo">Taxa de inadimplência</div>
          <div className="kpi-valor kpi-valor-erro">
            {relatorio.taxaInadimplencia.toLocaleString('pt-BR')}%
          </div>
          <div className="kpi-detalhe">
            Sobre {formatBRL(relatorio.totalCarteiraAberta)} em aberto
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-rotulo">Clientes inadimplentes</div>
          <div className="kpi-valor">{relatorio.quantidadeClientesInadimplentes}</div>
          <div className="kpi-detalhe">Com ao menos 1 atraso</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-rotulo">Atraso médio</div>
          <div className="kpi-valor">{relatorio.atrasoMedioDias}d</div>
          <div className="kpi-detalhe">Média das parcelas vencidas</div>
        </div>
      </div>

      <div className="aging-grid" role="group" aria-label="Filtrar por faixa de atraso">
        {relatorio.resumoPorFaixa.map((faixa) => {
          const ativa = faixaSelecionada === faixa.faixa
          return (
            <button
              key={faixa.faixa}
              type="button"
              className={`aging-card ${ativa ? 'aging-card-ativo' : ''}`}
              aria-pressed={ativa}
              onClick={() => setFaixaSelecionada(ativa ? 'todas' : faixa.faixa)}
            >
              <div className="aging-cabecalho">
                <span className="aging-faixa">{faixa.rotulo}</span>
                <span className="aging-pct">
                  {faixa.percentualDoVencido.toLocaleString('pt-BR')}%
                </span>
              </div>
              <div className="aging-valor">{formatBRL(faixa.valorTotal)}</div>
              <div className="detalhe">
                {faixa.quantidadeParcelas} parc. · {faixa.quantidadeClientes} cli.
              </div>
              <progress
                className="barra-progresso barra-progresso-erro"
                value={faixa.percentualDoVencido}
                max={100}
                aria-label={`${faixa.rotulo}: ${faixa.percentualDoVencido}%`}
              />
            </button>
          )
        })}
      </div>

      {faixaSelecionada !== 'todas' && (
        <div className="relatorio-chips">
          <button
            type="button"
            className="chip-filtro chip-filtro-ativo"
            onClick={() => setFaixaSelecionada('todas')}
          >
            Mostrar todas as faixas ({relatorio.itens.length})
          </button>
        </div>
      )}

      {itensFiltrados.length === 0 ? (
        <div className="card relatorio-vazio">
          <Icone nome="sucesso" size={28} />
          <div className="relatorio-vazio-titulo">Nenhuma parcela vencida nesta visão</div>
          <div className="relatorio-vazio-desc">
            {faixaSelecionada === 'todas'
              ? 'Sua carteira não possui parcelas em atraso na data atual.'
              : 'Não há parcelas vencidas na faixa de atraso selecionada.'}
          </div>
        </div>
      ) : (
        <div className="card">
          <div className="relatorio-tabela-wrap">
            <table className="relatorio-tabela">
              <thead>
                <tr>
                  <th>Cliente / Dívida</th>
                  <th>Vencimento</th>
                  <th>Atraso</th>
                  <th>WhatsApp</th>
                  <th className="col-num">Valor</th>
                </tr>
              </thead>
              <tbody>
                {itensFiltrados.map((item) => (
                  <tr key={item.parcelaId}>
                    <td>
                      <button
                        type="button"
                        className="link-cliente-inline"
                        onClick={() => navigate(`/clientes/${item.clienteId}`)}
                      >
                        {item.clienteNome}
                      </button>
                      <div className="detalhe">
                        {item.dividaDescricao} · Parcela #{item.numeroParcela}
                      </div>
                    </td>
                    <td>{formatBR(item.vencimento)}</td>
                    <td>
                      <span className="badge badge-vencida">{item.diasAtraso}d</span>
                    </td>
                    <td>
                      {item.ultimoLembreteEm ? (
                        <span className="lembrete-enviado-tag">
                          {formatarSeloLembreteEnviado(item.ultimoLembreteEm)}
                        </span>
                      ) : (
                        <span className="detalhe">Sem envio</span>
                      )}
                    </td>
                    <td className="col-num">
                      <strong>{formatBRL(item.valor)}</strong>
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
