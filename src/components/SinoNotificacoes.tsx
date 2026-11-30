import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { useAuth } from '../aws/auth'
import { listarVencimentosHoje } from '../db/repo'
import { obterEmpresaAtivaId } from '../db/tenant'
import { formatBR, todayISO } from '../domain/dates'
import { formatBRL } from '../domain/money'
import { somarVencimentosDoDia } from '../domain/notificacoes'
import {
  definirNotificacoesHabilitadas,
  notificacoesEstaoHabilitadas,
  obterStatusPermissaoNotificacao,
  solicitarPermissaoNotificacao,
  verificarENotificarVencimentosHoje,
  type StatusPermissaoNotificacao,
} from '../services/notificacoes'
import { Icone } from './Icones'
import { PopoverInfo } from './PopoverInfo'

/**
 * Sino de notificações no cabeçalho: exibe contador de dívidas com vencimento hoje,
 * lista clicável para abrir cada cliente e controle de alertas nativos do dispositivo.
 */
export function SinoNotificacoes() {
  const { situacao } = useAuth()
  const navigate = useNavigate()
  const [hoje, setHoje] = useState(() => todayISO())
  const [permissao, setPermissao] = useState<StatusPermissaoNotificacao>(() =>
    obterStatusPermissaoNotificacao(),
  )
  const [habilitadas, setHabilitadas] = useState(() => notificacoesEstaoHabilitadas())
  const [solicitando, setSolicitando] = useState(false)

  const ativo = situacao === 'autorizado' || situacao === 'offline'

  const itens = useLiveQuery(
    () => (ativo ? listarVencimentosHoje(hoje) : []),
    [ativo, hoje],
    [],
  )

  useEffect(() => {
    function aoVoltarFoco() {
      if (document.visibilityState === 'visible') {
        const atual = todayISO()
        setHoje((prev) => (prev === atual ? prev : atual))
        setPermissao(obterStatusPermissaoNotificacao())
      }
    }
    document.addEventListener('visibilitychange', aoVoltarFoco)
    return () => document.removeEventListener('visibilitychange', aoVoltarFoco)
  }, [])

  if (!ativo) return null

  const qtd = itens.length
  const totalHoje = somarVencimentosDoDia(itens)

  async function ativarAlertas() {
    setSolicitando(true)
    try {
      const resultado = await solicitarPermissaoNotificacao()
      setPermissao(resultado)
      if (resultado === 'granted') {
        setHabilitadas(true)
        const empresaId = obterEmpresaAtivaId()
        if (empresaId && itens.length > 0) {
          await verificarENotificarVencimentosHoje(empresaId, itens, hoje)
        }
      }
    } finally {
      setSolicitando(false)
    }
  }

  function alternarPausaAlertas() {
    const proximo = !habilitadas
    definirNotificacoesHabilitadas(proximo)
    setHabilitadas(proximo)
    if (proximo) {
      const empresaId = obterEmpresaAtivaId()
      if (empresaId && itens.length > 0) {
        void verificarENotificarVencimentosHoje(empresaId, itens, hoje)
      }
    }
  }

  return (
    <PopoverInfo
      classeGatilho={`sino-notificacoes${qtd > 0 ? ' sino-notificacoes-ativo' : ''}`}
      rotuloGatilho={
        qtd > 0
          ? `Notificações de vencimento: ${qtd} dívida${qtd > 1 ? 's' : ''} vence${qtd > 1 ? 'm' : ''} hoje`
          : 'Notificações de vencimento'
      }
      gatilho={
        <>
          <Icone nome="sino" size={16} />
          {qtd > 0 && <span className="sino-contador">{qtd > 9 ? '9+' : qtd}</span>}
        </>
      }
    >
      <div className="tooltip-titulo">Vencimentos de hoje · {formatBR(hoje)}</div>

      {qtd === 0 ? (
        <div className="tooltip-nota">Nenhuma dívida vence hoje.</div>
      ) : (
        <>
          <div className="tooltip-linha">
            <span>
              {qtd} parcela{qtd > 1 ? 's' : ''} hoje
            </span>
            <strong>{formatBRL(totalHoje)}</strong>
          </div>
          <div className="notif-lista">
            {itens.map((item) => (
              <button
                key={item.parcelaId}
                type="button"
                className="notif-item"
                onClick={() => navigate(`/clientes/${item.clienteId}`)}
              >
                <span className="notif-item-info">
                  <span className="notif-item-nome">{item.clienteNome}</span>
                  <span className="notif-item-detalhe">
                    {item.descricaoDivida || (item.recorrente ? 'Mensalidade' : 'Dívida')} · #
                    {item.numeroParcela}
                  </span>
                </span>
                <strong className="notif-item-valor">{formatBRL(item.valor)}</strong>
              </button>
            ))}
          </div>
        </>
      )}

      <div className="notif-rodape">
        {permissao === 'default' && (
          <button
            type="button"
            className="btn btn-primario btn-compacto btn-bloco"
            onClick={() => void ativarAlertas()}
            disabled={solicitando}
          >
            {solicitando ? 'Solicitando...' : 'Ativar alertas no dispositivo'}
          </button>
        )}

        {permissao === 'granted' && (
          <div className="notif-status-linha">
            <span className="tooltip-nota">
              {habilitadas ? 'Alertas no dispositivo ativos' : 'Alertas pausados'}
            </span>
            <button
              type="button"
              className="btn btn-secundario btn-compacto"
              onClick={alternarPausaAlertas}
            >
              {habilitadas ? 'Pausar' : 'Reativar'}
            </button>
          </div>
        )}

        {permissao === 'denied' && (
          <div className="tooltip-nota">
            Alertas bloqueados no navegador. Libere nas configurações do site para receber avisos.
          </div>
        )}

        {permissao === 'unsupported' && (
          <div className="tooltip-nota">
            Alertas do sistema indisponíveis neste navegador. Os vencimentos seguem visíveis aqui.
          </div>
        )}
      </div>
    </PopoverInfo>
  )
}
