import { useLiveQuery } from 'dexie-react-hooks'
import { useInRouterContext, useNavigate } from 'react-router-dom'
import { db } from '../db/db'
import { obterEmpresaAtivaId } from '../db/tenant'
import { useAuth } from '../aws/auth'
import { formatBRL } from '../domain/money'
import { obterDefinicaoPlano } from '../domain/planos'
import { PRECO_REFERENCIA_POR_CREDITO } from '../aws/empresas'
import { PopoverInfo } from './PopoverInfo'
import { Icone } from './Icones'

function BotaoExtrato() {
  const navigate = useNavigate()
  return (
    <button
      type="button"
      className="btn btn-secundario btn-compacto btn-bloco espaco-topo-sm"
      onClick={() => navigate('/empresa/creditos')}
    >
      <Icone nome="relatorio" size={14} />
      Ver extrato de créditos
    </button>
  )
}

// Selo discreto de saldo de créditos extras no cabeçalho. Ao clicar/tocar,
// abre um popover com o plano atual, saldo de créditos extras e atalho para o extrato.
export function SeloSaldo() {
  const { situacao } = useAuth()
  const temRouter = useInRouterContext()

  const empresa = useLiveQuery(() => {
    const id = obterEmpresaAtivaId()
    return id ? db.empresas.get(id) : undefined
  }, [])

  if (situacao !== 'autorizado' || empresa === undefined || empresa === null) return null

  const saldo = empresa.saldoCreditos
  const baixo = saldo <= 5
  const valor = formatBRL(saldo * PRECO_REFERENCIA_POR_CREDITO)
  const planoDef = obterDefinicaoPlano(empresa)

  return (
    <PopoverInfo
      classeGatilho={`selo-saldo${baixo ? ' selo-saldo-baixo' : ''}`}
      rotuloGatilho={`Saldo de créditos: ${saldo}`}
      gatilho={
        <>
          <Icone nome="credito" size={15} />
          <span>{saldo}</span>
        </>
      }
    >
      <span className="tooltip-titulo">{empresa.nome}</span>
      <span className="tooltip-linha">
        <span>Plano atual</span>
        <strong>{planoDef.nome}</strong>
      </span>
      <span className="tooltip-linha">
        <span>Créditos extras</span>
        <strong>{saldo}</strong>
      </span>
      <span className="tooltip-linha">
        <span>Valor equivalente</span>
        <strong>{valor}</strong>
      </span>
      <span className="tooltip-nota">
        Créditos extras são usados em serviços opcionais (como lembretes via WhatsApp e alteração
        de dívidas, 1 token por operação). Cadastros de clientes são cobertos pelo plano mensal e
        os créditos não expiram.
      </span>
      {baixo && (
        <span className="tooltip-alerta">
          <Icone nome="alerta" size={15} />
          <span>Saldo baixo para serviços extras — cadastros normais continuam liberados.</span>
        </span>
      )}
      {temRouter && <BotaoExtrato />}
    </PopoverInfo>
  )
}
