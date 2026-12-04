import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Header } from '../components/Header'
import { Icone, type NomeIcone } from '../components/Icones'
import { Toast } from '../components/Toast'
import { RelatorioInadimplencia } from '../components/relatorios/RelatorioInadimplencia'
import { RelatorioPrevisao } from '../components/relatorios/RelatorioPrevisao'
import { RelatorioCaixa } from '../components/relatorios/RelatorioCaixa'
import { RelatorioExtratoCliente } from '../components/relatorios/RelatorioExtratoCliente'
import { RelatorioRecorrencia } from '../components/relatorios/RelatorioRecorrencia'
import { RelatorioRanking } from '../components/relatorios/RelatorioRanking'
import { carregarBaseRelatorios, obterEmpresaAtiva } from '../db/repo'
import { todayISO } from '../domain/dates'

export type AbaRelatorio =
  | 'inadimplencia'
  | 'previsao'
  | 'caixa'
  | 'extrato'
  | 'recorrencia'
  | 'ranking'

interface DefinicaoAba {
  id: AbaRelatorio
  rotulo: string
  icone: NomeIcone
}

const ABAS: DefinicaoAba[] = [
  { id: 'inadimplencia', rotulo: 'Inadimplência', icone: 'alerta' },
  { id: 'previsao', rotulo: 'Previsão', icone: 'calendario' },
  { id: 'caixa', rotulo: 'Caixa', icone: 'credito' },
  { id: 'extrato', rotulo: 'Extrato do Cliente', icone: 'relatorio' },
  { id: 'recorrencia', rotulo: 'Recorrência (MRR)', icone: 'lista' },
  { id: 'ranking', rotulo: 'Ranking', icone: 'usuarios' },
]

function normalizarAba(valor: string | null): AbaRelatorio {
  if (ABAS.some((a) => a.id === valor)) {
    return valor as AbaRelatorio
  }
  return 'inadimplencia'
}

/**
 * Central de Relatórios financeiros e de carteira da empresa.
 * Funciona 100% offline sobre o Dexie local e fica liberada para todos os planos
 * (inclusive quando a assinatura estiver suspensa em modo somente leitura).
 */
export function Relatorios() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [toast, setToast] = useState<string | null>(null)

  const abaAtiva = normalizarAba(searchParams.get('aba'))
  const clienteIdParam = searchParams.get('clienteId')

  const base = useLiveQuery(() => carregarBaseRelatorios(), [])
  const empresa = useLiveQuery(() => obterEmpresaAtiva(), [])
  const hoje = todayISO()

  function trocarAba(novaAba: AbaRelatorio) {
    const proximo = new URLSearchParams(searchParams)
    proximo.set('aba', novaAba)
    if (novaAba !== 'extrato') {
      proximo.delete('clienteId')
    }
    setSearchParams(proximo, { replace: true })
  }

  return (
    <>
      <Header titulo="Relatórios" mostrarVoltar />
      <div className="container container-relatorios">
        <div
          className="relatorios-abas nao-imprimir"
          role="tablist"
          aria-label="Seções de relatórios"
        >
          {ABAS.map((aba) => {
            const selecionada = abaAtiva === aba.id
            return (
              <button
                key={aba.id}
                type="button"
                role="tab"
                aria-selected={selecionada}
                className={`relatorio-aba ${selecionada ? 'relatorio-aba-ativa' : ''}`}
                onClick={() => trocarAba(aba.id)}
              >
                <Icone nome={aba.icone} size={15} />
                <span>{aba.rotulo}</span>
              </button>
            )
          })}
        </div>

        {base === undefined ? (
          <div className="vazio">Carregando relatórios...</div>
        ) : (
          <div role="tabpanel">
            {abaAtiva === 'inadimplencia' && (
              <RelatorioInadimplencia base={base} hojeISO={hoje} onToast={setToast} />
            )}
            {abaAtiva === 'previsao' && (
              <RelatorioPrevisao base={base} hojeISO={hoje} onToast={setToast} />
            )}
            {abaAtiva === 'caixa' && (
              <RelatorioCaixa base={base} hojeISO={hoje} onToast={setToast} />
            )}
            {abaAtiva === 'extrato' && (
              <RelatorioExtratoCliente
                base={base}
                empresa={empresa}
                clienteIdInicial={clienteIdParam}
                hojeISO={hoje}
                onToast={setToast}
              />
            )}
            {abaAtiva === 'recorrencia' && (
              <RelatorioRecorrencia base={base} hojeISO={hoje} onToast={setToast} />
            )}
            {abaAtiva === 'ranking' && (
              <RelatorioRanking base={base} hojeISO={hoje} onToast={setToast} />
            )}
          </div>
        )}
      </div>

      {toast && <Toast mensagem={toast} onFechar={() => setToast(null)} />}
    </>
  )
}
