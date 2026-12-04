import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icone } from '../Icones'
import { BotoesExportacao } from './BotoesExportacao'
import { formatBR, todayISO } from '../../domain/dates'
import { formatBRL } from '../../domain/money'
import { calcularReceitaRecorrente, type BaseDadosRelatorios } from '../../domain/relatorios'
import type { DadosExportacaoRelatorio } from '../../domain/exportacaoRelatorios'

export interface RelatorioRecorrenciaProps {
  base: BaseDadosRelatorios
  hojeISO?: string
  onToast: (msg: string) => void
}

export function RelatorioRecorrencia({
  base,
  hojeISO = todayISO(),
  onToast,
}: RelatorioRecorrenciaProps) {
  const navigate = useNavigate()
  const relatorio = useMemo(() => calcularReceitaRecorrente(base, hojeISO), [base, hojeISO])

  function montarDadosExportacao(): DadosExportacaoRelatorio {
    return {
      nomeBase: `receita_recorrente_${relatorio.mesReferencia}`,
      nomeAba: 'Receita Recorrente',
      metadados: [
        ['Relatorio', 'Receita Recorrente (MRR do Cliente)'],
        ['Mes referencia', relatorio.mesReferencia],
        ['MRR ativo (R$)', relatorio.mrrAtivo.toFixed(2).replace('.', ',')],
        ['Contratos ativos', String(relatorio.contratosAtivos)],
        ['Encerrados no mes', String(relatorio.encerradosNoMes)],
        ['Adimplencia mensal (%)', `${relatorio.adimplenciaMensal}%`],
      ],
      cabecalhos: [
        'Cliente',
        'Contrato / Mensalidade',
        'Dia vencimento',
        'Valor mensal (R$)',
        'Situacao',
        'Proximo vencimento',
        'Mensalidades pagas',
        'Total recebido (R$)',
      ],
      linhas: relatorio.contratos.map((c) => [
        c.clienteNome,
        c.descricao,
        c.diaVencimento,
        c.valorMensal,
        c.situacaoPagamento === 'em_dia'
          ? 'Em dia'
          : c.situacaoPagamento === 'atrasado'
            ? 'Em atraso'
            : 'Encerrado',
        c.proximoVencimento ? formatBR(c.proximoVencimento) : '-',
        c.parcelasPagas,
        c.totalRecebidoContrato,
      ]),
    }
  }

  return (
    <section aria-label="Relatório de Receita Recorrente">
      <div className="relatorio-topo">
        <div>
          <h2 className="relatorio-topo-titulo">Receita Recorrente (MRR do Cliente)</h2>
          <div className="relatorio-topo-sub">
            Visão consolidada das mensalidades recorrentes ativas e encerradas
          </div>
        </div>
        <BotoesExportacao
          montarDados={montarDadosExportacao}
          desabilitado={relatorio.contratos.length === 0}
          onSucesso={onToast}
          onErro={onToast}
        />
      </div>

      <div className="relatorio-kpis">
        <div className="kpi-card">
          <div className="kpi-rotulo">MRR ativo</div>
          <div className="kpi-valor kpi-valor-sucesso">{formatBRL(relatorio.mrrAtivo)}</div>
          <div className="kpi-detalhe">Ticket médio {formatBRL(relatorio.ticketMedioMensal)}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-rotulo">Contratos ativos</div>
          <div className="kpi-valor">{relatorio.contratosAtivos}</div>
          <div className="kpi-detalhe">
            {relatorio.contratosEmDia} em dia · {relatorio.contratosAtrasados} em atraso
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-rotulo">Encerrados no mês</div>
          <div className="kpi-valor">{relatorio.encerradosNoMes}</div>
          <div className="kpi-detalhe">Referência {relatorio.mesReferencia}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-rotulo">Adimplência mensal</div>
          <div className="kpi-valor kpi-valor-sucesso">
            {relatorio.adimplenciaMensal.toLocaleString('pt-BR')}%
          </div>
          <div className="kpi-detalhe">
            {relatorio.valorInadimplenteRecorrente > 0
              ? `${formatBRL(relatorio.valorInadimplenteRecorrente)} vencido`
              : 'Sem atrasos recorrentes'}
          </div>
        </div>
      </div>

      {relatorio.contratos.length === 0 ? (
        <div className="card relatorio-vazio">
          <Icone nome="calendario" size={28} />
          <div className="relatorio-vazio-titulo">Nenhuma mensalidade recorrente cadastrada</div>
          <div className="relatorio-vazio-desc">
            Ao cadastrar dívidas marcadas como Mensalidade recorrente, o acompanhamento de MRR e
            adimplência aparecerá aqui.
          </div>
        </div>
      ) : (
        <div className="card">
          <div className="relatorio-tabela-wrap">
            <table className="relatorio-tabela">
              <thead>
                <tr>
                  <th>Cliente / Contrato</th>
                  <th>Vencimento</th>
                  <th>Situação</th>
                  <th className="col-num">Valor mensal</th>
                </tr>
              </thead>
              <tbody>
                {relatorio.contratos.map((c) => (
                  <tr key={c.dividaId}>
                    <td>
                      <button
                        type="button"
                        className="link-cliente-inline"
                        onClick={() => navigate(`/clientes/${c.clienteId}`)}
                      >
                        {c.clienteNome}
                      </button>
                      <div className="detalhe">
                        {c.descricao} · {c.parcelasPagas} paga(s) (
                        {formatBRL(c.totalRecebidoContrato)})
                      </div>
                    </td>
                    <td>
                      <div>Todo dia {c.diaVencimento}</div>
                      {c.proximoVencimento && (
                        <div className="detalhe">Próx. {formatBR(c.proximoVencimento)}</div>
                      )}
                    </td>
                    <td>
                      {c.situacaoPagamento === 'em_dia' ? (
                        <span className="badge badge-quitada">Em dia</span>
                      ) : c.situacaoPagamento === 'atrasado' ? (
                        <span className="badge badge-vencida">Em atraso</span>
                      ) : (
                        <span className="badge badge-recorrente">Encerrado</span>
                      )}
                    </td>
                    <td className="col-num">
                      <strong>{formatBRL(c.valorMensal)}</strong>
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
