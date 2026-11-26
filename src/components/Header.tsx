import { useNavigate } from 'react-router-dom'
import { StatusConexao } from './StatusConexao'
import { StatusSync } from './StatusSync'
import { SeloSaldo } from './SeloSaldo'
import { Icone } from './Icones'
import { useAuth } from '../aws/auth'

export interface HeaderProps {
  /** Título principal exibido na barra superior (truncado com reticências se necessário). */
  titulo: string
  /** Exibe o botão de voltar para a tela anterior. */
  mostrarVoltar?: boolean
}

export function Header({ titulo, mostrarVoltar }: HeaderProps) {
  const navigate = useNavigate()
  const { situacao, sair } = useAuth()

  return (
    <header className="app-header">
      <div className="header-esquerda">
        {mostrarVoltar && (
          <button
            type="button"
            className="voltar"
            onClick={() => navigate(-1)}
            aria-label="Voltar"
          >
            <Icone nome="voltar" size={16} />
            <span className="voltar-texto">Voltar</span>
          </button>
        )}
        <h1 title={titulo}>{titulo}</h1>
      </div>

      <div className="header-acoes">
        {/* Saldo de créditos (discreto) para usuários de empresa. */}
        <SeloSaldo />
        {/* Quando integrado à AWS, mostra status de sync; senão, online/offline. */}
        {situacao === 'autorizado' ? <StatusSync /> : <StatusConexao />}
        {(situacao === 'autorizado' || situacao === 'super_admin') && (
          <button
            type="button"
            className="voltar"
            onClick={() => void sair()}
            aria-label="Sair"
          >
            Sair
          </button>
        )}
      </div>
    </header>
  )
}
