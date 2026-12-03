import { useState } from 'react'
import { useNavigate, useParams, useLocation } from 'react-router-dom'
import { Header } from '../components/Header'
import { Icone } from '../components/Icones'
import { FormularioDivida, type DadosFormularioDivida } from '../components/FormularioDivida'
import { criarDivida } from '../db/repo'

export function NovaDivida() {
  const { clienteId } = useParams<{ clienteId: string }>()
  const navigate = useNavigate()
  const location = useLocation()
  const vindoDeCadastro = Boolean((location.state as { novoCliente?: boolean } | null)?.novoCliente)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState<string | null>(null)

  async function salvar(dados: DadosFormularioDivida) {
    if (!clienteId) return
    setErro(null)
    setSalvando(true)
    try {
      await criarDivida(clienteId, {
        descricao: dados.descricao,
        valorTotal: dados.valor,
        numeroParcelas: dados.numeroParcelas,
        diaVencimento: dados.diaVencimento,
        primeiraData: dados.primeiraData,
        recorrente: dados.recorrente,
      })
      navigate(`/clientes/${clienteId}`, { replace: true })
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao cadastrar dívida.')
    } finally {
      setSalvando(false)
    }
  }

  function pular() {
    if (!clienteId) return
    navigate(`/clientes/${clienteId}`, { replace: true })
  }

  return (
    <>
      <Header titulo="Vincular dívida" mostrarVoltar />
      <div className="container">
        {vindoDeCadastro && (
          <div className="card card-aviso card-aviso-sucesso">
            <Icone nome="sucesso" size={18} />
            <div>
              Cliente cadastrado. Agora você pode vincular uma dívida ou pular esta etapa.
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
          modo="criacao"
          textoBotao="Salvar dívida"
          textoBotaoSecundario="Pular"
          onBotaoSecundario={pular}
          salvando={salvando}
          onSubmit={salvar}
        />
      </div>
    </>
  )
}
