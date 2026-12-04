import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icone } from '../Icones'
import { BotoesExportacao } from './BotoesExportacao'
import { formatBR, todayISO } from '../../domain/dates'
import { formatBRL } from '../../domain/money'
import {
  calcularPrevisaoRecebimentos,
  obterPeriodoPrevisao,
  type BaseDadosRelatorios,
  type HorizontePrevisao,
} from '../../domain/relatorios'
import type { DadosExportacaoRelatorio } from '../../domain/exportacaoRelatorios'

export interface RelatorioPrevisaoProps {
  base: BaseDadosRelatorios
  hojeISO?: string
  onToast: (msg: string) => void
}

const HORIZONTES: Array<{ dias: HorizontePrevisao; rotulo: string }> = [
  { dias: 7, rotulo: '7 dias' },
  { dias: 15, rotulo: '15 dias' },
  { dias: 30, rotulo: '30 dias' },
  { dias: 90, rotulo: '90 dias' },
]

export function RelatorioPrevisao({
  base,
  hojeISO = todayISO(),
  onToast,
}: RelatorioPrevisaoProps) {
  const navigate = useNavigate()
  const inicial = obterPeriodoPrevisao(30, hojeISO)
  const [horizonteAtivo, setHorizonteAtivo] = useState<HorizontePrevisao | 'personalizado'>(30)
  const [inicio, setInicio] = useState(inicial.inicioISO)
  const [fim, setFim] = useState(inicial.fimISO)

  function selecionarHorizonte(dias: HorizontePrevisao) {
    const periodo = obterPeriodoPrevisao(dias, hojeISO)
    setHorizonteAtivo(dias)
    setInicio(periodo.inicioISO)
    setFim(periodo.fimISO)
  }

  const periodoInvalido = Boolean(inicio && fim && inicio > fim)

  const relatorio = useMemo(() => {
    if (periodoInvalido) return null
    return calcularPrevisaoRecebimentos(base, inicio, fim)
  }, [base, inicio, fim, periodoInvalido])

  function montarDadosExportacao(): DadosExportacaoRelatorio {
    const itens = relatorio?.itens ?? []
    return {
      nomeBase: `previsao_recebimentos_${inicio}_a_${fim}`,
      nomeAba: 'Previsao Recebimentos',
      metadados: [
        ['Relatorio', 'Previsao de Recebimentos (Contas a Receber)'],
        ['Periodo', `${formatBR(inicio)} a ${formatBR(fim)}`],
        ['Total previsto (R$)', (relatorio?.totalPrevisto ?? 0).toFixed(2).replace('.', ',')],
        ['Parceladas (R$)', (relatorio?.totalParcelado ?? 0).toFixed(2).replace('.', ',')],
        ['Recorrentes (R$)', (relatorio?.totalRecorrente ?? 0).toFixed(2).replace('.', ',')],
      ],
      cabecalhos: [
        'Vencimento',
        'Cliente',
        'Divida',
        'Tipo',
        'Parcela',
        'Origem',
        'Valor (R$)',
      ],
      linhas: itens.map((item) => [
        formatBR(item.vencimento),
        item.clienteNome,
        item.dividaDescricao,
        item.recorrente ? 'Mensalidade recorrente' : 'Dívida parcelada',
        `#${item.numeroParcela}`,
        item.projetada ? 'Projeção mensal' : 'Parcela aberta',
        item.valor,
      ]),
    }
  }

  return (
    <section aria-label="Relatório de Previsão de Recebimentos">
      <div className="relatorio-topo">
        <div>
          <h2 className="relatorio-topo-titulo">Previsão de Recebimentos (Contas a Receber)</h2>
          <div className="relatorio-topo-sub">
            Projeção de parcelas abertas e mensalidades recorrentes no período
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
        <div className="relatorio-chips" role="group" aria-label="Atalhos de horizonte">
          {HORIZONTES.map((h) => (
            <button
              key={h.dias}
              type="button"
              className={`chip-filtro ${horizonteAtivo === h.dias ? 'chip-filtro-ativo' : ''}`}
              onClick={() => selecionarHorizonte(h.dias)}
            >
              Próximos {h.rotulo}
            </button>
          ))}
        </div>

        <div className="linha">
          <div className="form-group form-group-compacto">
            <label htmlFor="previsao-inicio">Início</label>
            <input
              id="previsao-inicio"
              type="date"
              value={inicio}
              onChange={(e) => {
                setHorizonteAtivo('personalizado')
                setInicio(e.target.value)
              }}
            />
          </div>
          <div className="form-group form-group-compacto">
            <label htmlFor="previsao-fim">Fim</label>
            <input
              id="previsao-fim"
              type="date"
              value={fim}
              onChange={(e) => {
                setHorizonteAtivo('personalizado')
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
              <div className="kpi-rotulo">Total previsto</div>
              <div className="kpi-valor kpi-valor-sucesso">
                {formatBRL(relatorio.totalPrevisto)}
              </div>
              <div className="kpi-detalhe">
                {relatorio.quantidadeParcelas} lançamento(s) · {relatorio.quantidadeClientes} cli.
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-rotulo">Dívidas parceladas</div>
              <div className="kpi-valor">{formatBRL(relatorio.totalParcelado)}</div>
              <div className="kpi-detalhe">{relatorio.quantidadeParceladas} parcela(s)</div>
            </div>
            <div className="kpi-card">
              <div className="kpi-rotulo">Mensalidades recorrentes</div>
              <div className="kpi-valor">{formatBRL(relatorio.totalRecorrente)}</div>
              <div className="kpi-detalhe">{relatorio.quantidadeRecorrentes} mensalidade(s)</div>
            </div>
          </div>

          {relatorio.itens.length === 0 ? (
            <div className="card relatorio-vazio">
              <Icone nome="calendario" size={28} />
              <div className="relatorio-vazio-titulo">Nenhum recebimento previsto no período</div>
              <div className="relatorio-vazio-desc">
                Não existem parcelas abertas com vencimento entre {formatBR(inicio)} e{' '}
                {formatBR(fim)}.
              </div>
            </div>
          ) : (
            <div className="card">
              <div className="relatorio-tabela-wrap">
                <table className="relatorio-tabela">
                  <thead>
                    <tr>
                      <th>Vencimento</th>
                      <th>Cliente / Dívida</th>
                      <th>Modalidade</th>
                      <th className="col-num">Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {relatorio.itens.map((item) => (
                      <tr key={item.id}>
                        <td>{formatBR(item.vencimento)}</td>
                        <td>
                          <button
                            type="button"
                            className="link-cliente-inline"
                            onClick={() => navigate(`/clientes/${item.clienteId}`)}
                          >
                            {item.clienteNome}
                          </button>
                          <div className="detalhe">
                            {item.dividaDescricao} · #{item.numeroParcela}
                          </div>
                        </td>
                        <td>
                          {item.recorrente ? (
                            <span className="badge badge-recorrente">
                              {item.projetada ? 'Recorrente (projeção)' : 'Recorrente'}
                            </span>
                          ) : (
                            <span className="badge badge-vencer">Parcelada</span>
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
        </>
      )}
    </section>
  )
}
