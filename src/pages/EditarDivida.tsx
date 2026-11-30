import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Header } from '../components/Header'
import { Icone } from '../components/Icones'
import { FormularioDivida, type DadosFormularioDivida } from '../components/FormularioDivida'
import { db } from '../db/db'
import { editarDivida, listarParcelasDaDivida } from '../db/repo'
import { resumirParaEdicao } from '../domain/parcelas'
import { formatBRL } from '../domain/money'
import { todayISO } from '../domain/dates'

export function EditarDivida() {
  const { clienteId, dividaId } = useParams<{ clienteId: string; dividaId: string }>()
  const navigate = useNavigate()
  const [salvando, setSalvando] = useState(false)

  const divida = useLiveQuery(
    () => (dividaId ? db.dividas.get(dividaId) : undefined),
    [dividaId],
  )
  const parcelas = useLiveQuery(
    () => (dividaId ? listarParcelasDaDivida(dividaId) : []),
    [dividaId],
  )

  const resumo = useMemo(
    () => (parcelas ? resumirParaEdicao(parcelas) : null),
    [parcelas],
  )

  if (divida === undefined || parcelas === undefined || resumo === null) {
    return (
      <>
        <Header titulo="Editar dívida" mostrarVoltar />
        <div className="container">
          <div className="vazio">Carregando...</div>
        </div>
      </>
    )
  }

  if (!divida) {
    return (
      <>
        <Header titulo="Editar dívida" mostrarVoltar />
        <div className="container">
          <div className="vazio">Dívida não encontrada.</div>
        </div>
      </>
    )
  }

  const pagas = parcelas.filter((p) => p.status === 'paga').sort((a, b) => a.numero - b.numero)
  const abertas = parcelas.filter((p) => p.status === 'aberta')
  const proximaData = abertas.map((p) => p.vencimento).sort()[0] ?? todayISO()

  async function salvar(dados: DadosFormularioDivida) {
    if (!dividaId || !clienteId) return
    setSalvando(true)
    try {
      await editarDivida(dividaId, {
        descricao: dados.descricao,
        novoValorAberto: dados.recorrente || dados.numeroParcelas >= 1 ? dados.valor : 0,
        numeroParcelasAbertas: dados.numeroParcelas,
        diaVencimento: dados.diaVencimento,
        primeiraData: dados.primeiraData,
        recorrente: dados.recorrente,
      })
      navigate(`/clientes/${clienteId}`, { replace: true })
    } finally {
      setSalvando(false)
    }
  }

  const blocoPagas =
    pagas.length > 0 ? (
      <div className="card">
        <div className="secao-titulo secao-titulo-topo">Parcelas pagas (mantidas)</div>
        {pagas.map((p) => (
          <div key={p.id} className="parcela-linha">
            <span className="p-num">#{p.numero}</span>
            <span className="p-info">
              <span className="badge badge-quitada">Paga</span>
            </span>
            <strong>{formatBRL(p.valor)}</strong>
          </div>
        ))}
      </div>
    ) : null

  return (
    <>
      <Header titulo="Editar dívida" mostrarVoltar />
      <div className="container">
        {resumo.qtdPagas > 0 && (
          <div className="card card-aviso card-aviso-sucesso">
            <Icone nome="sucesso" size={18} />
            <div>
              <strong>{resumo.qtdPagas}</strong> parcela(s) já paga(s), somando{' '}
              <strong>{formatBRL(resumo.totalPago)}</strong>, serão <strong>mantidas</strong>. Você
              está editando apenas as parcelas em aberto.
            </div>
          </div>
        )}

        <FormularioDivida
          key={divida.id}
          modo="edicao"
          inicial={{
            descricao: divida.descricao ?? '',
            valor: divida.recorrente ? divida.valorTotal : resumo.totalAberto,
            numeroParcelas: resumo.qtdAbertas || 1,
            diaVencimento: divida.diaVencimento,
            primeiraData: proximaData,
            recorrente: Boolean(divida.recorrente),
          }}
          numeroInicialParcela={resumo.maiorNumeroPago + 1}
          conteudoAntesPrevia={blocoPagas}
          textoBotao="Salvar alterações"
          salvando={salvando}
          onSubmit={salvar}
        />
      </div>
    </>
  )
}
