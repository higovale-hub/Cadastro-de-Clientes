import { useLiveQuery } from 'dexie-react-hooks'
import { useAuth } from '../aws/auth'
import { obterEmpresaAtiva } from '../db/repo'
import { formatBR } from '../domain/dates'
import { avaliarStatusAssinatura, obterDefinicaoPlano } from '../domain/planos'
import { Icone } from './Icones'

/**
 * Faixa exibida abaixo do cabeçalho quando a assinatura mensal da empresa
 * está em carência ou suspensa (modo somente leitura).
 */
export function BannerAssinatura() {
  const { situacao } = useAuth()
  const empresa = useLiveQuery(
    () => (situacao === 'autorizado' ? obterEmpresaAtiva() : undefined),
    [situacao],
  )

  if (situacao !== 'autorizado' || !empresa) return null

  const status = avaliarStatusAssinatura(empresa)
  if (status === 'ativa') return null

  const plano = obterDefinicaoPlano(empresa)
  const dataVenc = empresa.assinaturaValidaAte ? formatBR(empresa.assinaturaValidaAte) : null

  if (status === 'suspensa') {
    return (
      <div className="barra-assinatura barra-assinatura-suspensa" role="alert">
        <Icone nome="alerta" size={16} />
        <span>
          <strong>Assinatura suspensa ({plano.nome}):</strong> modo somente leitura ativo — você
          pode consultar clientes e dar baixa em parcelas, mas novos cadastros estão bloqueados até
          regularizar.
        </span>
      </div>
    )
  }

  return (
    <div className="barra-assinatura barra-assinatura-carencia" role="status">
      <Icone nome="alerta" size={16} />
      <span>
        <strong>Assinatura em carência ({plano.nome}):</strong>{' '}
        {dataVenc ? `venceu em ${dataVenc}. ` : ''}
        Regularize em breve para evitar o modo somente leitura.
      </span>
    </div>
  )
}
