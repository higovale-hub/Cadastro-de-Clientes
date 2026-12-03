import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Header } from '../components/Header'
import { Icone } from '../components/Icones'
import { ModalConfirmacao } from '../components/ModalConfirmacao'
import { Toast } from '../components/Toast'
import { FormularioDivida, type DadosFormularioDivida } from '../components/FormularioDivida'
import { db } from '../db/db'
import { editarDivida, listarParcelasDaDivida, obterEmpresaAtiva } from '../db/repo'
import { CUSTO_EDICAO_DIVIDA } from '../domain/creditos'
import { houveAlteracaoDivida, resumirParaEdicao } from '../domain/parcelas'
import { avaliarStatusAssinatura } from '../domain/planos'
import { formatBRL } from '../domain/money'
import { todayISO } from '../domain/dates'

export function EditarDivida() {
  const { clienteId, dividaId } = useParams<{ clienteId: string; dividaId: string }>()
  const navigate = useNavigate()
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [dadosPendentes, setDadosPendentes] = useState<DadosFormularioDivida | null>(null)

  const divida = useLiveQuery(
    () => (dividaId ? db.dividas.get(dividaId) : undefined),
    [dividaId],
  )
  const parcelas = useLiveQuery(
    () => (dividaId ? listarParcelasDaDivida(dividaId) : []),
    [dividaId],
  )
  const empresa = useLiveQuery(() => obterEmpresaAtiva(), [])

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

  const saldoAtual = empresa?.saldoCreditos ?? 0
  const assinaturaSuspensa = empresa ? avaliarStatusAssinatura(empresa) === 'suspensa' : false
  const semSaldo = empresa !== undefined && saldoAtual < CUSTO_EDICAO_DIVIDA

  const valorInicial = divida.recorrente ? divida.valorTotal : resumo.totalAberto
  const parcelasIniciais = divida.recorrente ? 1 : resumo.qtdAbertas || 1

  function aoSubmeterFormulario(dados: DadosFormularioDivida) {
    setErro(null)

    if (assinaturaSuspensa) {
      setErro(
        'Assinatura suspensa por pendência. Regularize o plano para editar dívidas (consulta e baixas continuam liberadas).',
      )
      return
    }

    const alterou = houveAlteracaoDivida(
      {
        descricao: divida?.descricao ?? '',
        valorAberto: valorInicial,
        numeroParcelasAbertas: parcelasIniciais,
        diaVencimento: divida?.diaVencimento ?? dados.diaVencimento,
        primeiraData: proximaData,
        recorrente: Boolean(divida?.recorrente),
      },
      {
        descricao: dados.descricao,
        valorAberto: dados.recorrente || dados.numeroParcelas >= 1 ? dados.valor : 0,
        numeroParcelasAbertas: dados.recorrente ? 1 : dados.numeroParcelas,
        diaVencimento: dados.diaVencimento,
        primeiraData: dados.primeiraData,
        recorrente: dados.recorrente,
      },
    )

    if (!alterou) {
      setToast('Nenhuma alteração detectada.')
      return
    }

    if (saldoAtual < CUSTO_EDICAO_DIVIDA) {
      setErro(
        'Saldo insuficiente: alterar esta dívida consome 1 token (crédito). Solicite uma recarga para continuar.',
      )
      return
    }

    setDadosPendentes(dados)
  }

  async function confirmarAlteracao() {
    if (!dividaId || !clienteId || !dadosPendentes) return
    setSalvando(true)
    setErro(null)
    try {
      await editarDivida(dividaId, {
        descricao: dadosPendentes.descricao,
        novoValorAberto:
          dadosPendentes.recorrente || dadosPendentes.numeroParcelas >= 1
            ? dadosPendentes.valor
            : 0,
        numeroParcelasAbertas: dadosPendentes.numeroParcelas,
        diaVencimento: dadosPendentes.diaVencimento,
        primeiraData: dadosPendentes.primeiraData,
        recorrente: dadosPendentes.recorrente,
      })
      setDadosPendentes(null)
      navigate(`/clientes/${clienteId}`, {
        replace: true,
        state: { toast: 'Dívida atualizada. 1 token utilizado.' },
      })
    } catch (e) {
      setDadosPendentes(null)
      setErro(e instanceof Error ? e.message : 'Erro ao atualizar dívida.')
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
        {assinaturaSuspensa ? (
          <div className="card card-aviso card-aviso-erro" role="alert">
            <Icone nome="alerta" size={18} />
            <div>
              <strong>Assinatura suspensa (modo somente leitura):</strong> regularize o plano para
              alterar dívidas.
            </div>
          </div>
        ) : semSaldo ? (
          <div className="card card-aviso card-aviso-erro" role="alert">
            <Icone nome="alerta" size={18} />
            <div className="card-cabecalho-principal">
              <div>
                <strong>Saldo insuficiente para editar dívida.</strong> Alterar esta dívida consome{' '}
                <strong>{CUSTO_EDICAO_DIVIDA} token (crédito)</strong>. Saldo atual: <strong>0</strong>.
              </div>
              <button
                type="button"
                className="btn btn-secundario btn-compacto espaco-topo-sm"
                onClick={() => navigate('/empresa/creditos')}
              >
                <Icone nome="credito" size={15} />
                Ver extrato e créditos
              </button>
            </div>
          </div>
        ) : (
          <div className="card card-aviso card-aviso-info">
            <Icone nome="credito" size={18} />
            <div>
              Alterar esta dívida consome <strong>{CUSTO_EDICAO_DIVIDA} token (crédito)</strong>.
              Saldo atual: <strong>{saldoAtual}</strong>.
            </div>
          </div>
        )}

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

        {erro && (
          <div className="card card-aviso card-aviso-erro" role="alert">
            <Icone nome="alerta" size={18} />
            <div>{erro}</div>
          </div>
        )}

        <FormularioDivida
          key={divida.id}
          modo="edicao"
          inicial={{
            descricao: divida.descricao ?? '',
            valor: valorInicial,
            numeroParcelas: parcelasIniciais,
            diaVencimento: divida.diaVencimento,
            primeiraData: proximaData,
            recorrente: Boolean(divida.recorrente),
          }}
          numeroInicialParcela={resumo.maiorNumeroPago + 1}
          conteudoAntesPrevia={blocoPagas}
          textoBotao="Salvar alterações"
          salvando={salvando || assinaturaSuspensa}
          onSubmit={aoSubmeterFormulario}
        />
      </div>

      {toast && <Toast mensagem={toast} onFechar={() => setToast(null)} />}

      {dadosPendentes && (
        <ModalConfirmacao
          titulo="Confirmar alteração da dívida"
          mensagem={`Custo da operação: ${CUSTO_EDICAO_DIVIDA} token (crédito). Saldo atual: ${saldoAtual} → Saldo após alteração: ${Math.max(0, saldoAtual - CUSTO_EDICAO_DIVIDA)}. As parcelas já pagas serão preservadas.`}
          textoConfirmar="Confirmar e usar 1 token"
          variante="primario"
          carregando={salvando}
          onCancelar={() => setDadosPendentes(null)}
          onConfirmar={() => void confirmarAlteracao()}
        />
      )}
    </>
  )
}
