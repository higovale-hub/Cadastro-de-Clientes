import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { StatusConexao } from './StatusConexao'
import { StatusSync } from './StatusSync'
import { SeloSaldo } from './SeloSaldo'
import { SinoNotificacoes } from './SinoNotificacoes'
import { BannerAssinatura } from './BannerAssinatura'
import { Icone } from './Icones'
import { LogoMarca } from './LogoMarca'
import { useAuth } from '../aws/auth'

export interface HeaderProps {
  /** Título principal exibido na barra superior (truncado com reticências se necessário). */
  titulo: string
  /** Exibe o botão de voltar para a tela anterior. */
  mostrarVoltar?: boolean
}

export function Header({ titulo, mostrarVoltar }: HeaderProps) {
  const navigate = useNavigate()
  const location = useLocation()
  const { situacao, sair, ehSuperAdmin, empresaSimulada, voltarParaBackoffice } = useAuth()
  const [voltandoBackoffice, setVoltandoBackoffice] = useState(false)

  const mostrarBarraBackoffice = Boolean(ehSuperAdmin && empresaSimulada && situacao === 'autorizado')
  const mostrarAtalhoRelatorios =
    (situacao === 'autorizado' || situacao === 'offline') && location.pathname !== '/relatorios'

  async function irParaBackoffice() {
    if (voltandoBackoffice) return
    setVoltandoBackoffice(true)
    try {
      await voltarParaBackoffice()
      navigate('/backoffice', { replace: true })
    } finally {
      setVoltandoBackoffice(false)
    }
  }

  return (
    <>
      <header className="app-header">
        <div className="header-esquerda">
          {mostrarVoltar ? (
            <button
              type="button"
              className="voltar"
              onClick={() => navigate(-1)}
              aria-label="Voltar"
            >
              <Icone nome="voltar" size={16} />
              <span className="voltar-texto">Voltar</span>
            </button>
          ) : (
            <LogoMarca size={30} className="header-logo" />
          )}
          <h1 title={titulo}>{titulo}</h1>
        </div>

        <div className="header-acoes">
          {mostrarAtalhoRelatorios && (
            <button
              type="button"
              className="voltar"
              onClick={() => navigate('/relatorios')}
              aria-label="Relatórios"
              title="Central de Relatórios"
            >
              <Icone nome="relatorio" size={16} />
              <span className="voltar-texto">Relatórios</span>
            </button>
          )}
          {/* Alertas de vencimento do dia para usuários de empresa. */}
          <SinoNotificacoes />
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

      {/* Faixa exclusiva para o super-admin (higovale@gmail.com) ao navegar no painel de uma empresa. */}
      {mostrarBarraBackoffice && empresaSimulada && (
        <div className="barra-super-admin" role="region" aria-label="Modo backoffice">
          <span className="barra-super-admin-info">
            Painel de <strong>{empresaSimulada.nome}</strong>
          </span>
          <button
            type="button"
            className="btn btn-secundario btn-compacto"
            onClick={() => void irParaBackoffice()}
            disabled={voltandoBackoffice}
          >
            <Icone nome="voltar" size={15} />
            {voltandoBackoffice ? 'Voltando...' : 'Voltar ao Backoffice'}
          </button>
        </div>
      )}

      <BannerAssinatura />
    </>
  )
}
