import { useEffect, useState } from 'react'
import { useAuth } from '../aws/auth'
import { assinarSync, obterStatus, sincronizar, type StatusSync as Status } from '../aws/sync'
import { PopoverInfo } from './PopoverInfo'
import { Icone } from './Icones'

// Mostra o estado da sincronização com a nuvem e permite sincronizar
// manualmente pelo popover. Só aparece quando o app está integrado à AWS (autorizado).
export function StatusSync() {
  const { situacao } = useAuth()
  const [status, setStatus] = useState<Status | null>(null)

  useEffect(() => {
    if (situacao !== 'autorizado') return
    let ativo = true
    const atualizar = async () => {
      const s = await obterStatus()
      if (ativo) setStatus(s)
    }
    void atualizar()
    const cancelar = assinarSync(() => void atualizar())
    // Atualiza a contagem de pendências periodicamente.
    const intervalo = setInterval(() => void atualizar(), 4000)
    return () => {
      ativo = false
      cancelar()
      clearInterval(intervalo)
    }
  }, [situacao])

  if (situacao !== 'autorizado' || !status) return null

  const sincronizando = status.estado === 'sincronizando'
  const texto = sincronizando
    ? 'Sincronizando...'
    : status.pendencias > 0
      ? `${status.pendencias} pendente(s)`
      : 'Sincronizado'

  const ultima = status.ultimaSync
    ? new Date(status.ultimaSync).toLocaleString('pt-BR')
    : 'ainda não sincronizado'

  return (
    <PopoverInfo
      classeGatilho="status-conexao online"
      rotuloGatilho={`Sincronização: ${texto}`}
      gatilho={
        <>
          <span className="ponto" />
          <span className="status-texto">{texto}</span>
        </>
      }
    >
      <span className="tooltip-titulo">Sincronização</span>
      <span className="tooltip-linha">
        <span>Estado</span>
        <strong>{sincronizando ? 'Sincronizando' : 'Em dia'}</strong>
      </span>
      <span className="tooltip-linha">
        <span>Alterações pendentes</span>
        <strong>{status.pendencias}</strong>
      </span>
      <span className="tooltip-linha">
        <span>Última sincronização</span>
      </span>
      <span className="tooltip-nota">{ultima}</span>
      {status.ultimoErro && (
        <span className="tooltip-alerta">
          <Icone nome="alerta" size={15} />
          <span>{status.ultimoErro}</span>
        </span>
      )}
      <button
        type="button"
        className="btn btn-primario btn-compacto btn-bloco espaco-topo-sm"
        onClick={() => void sincronizar()}
        disabled={sincronizando}
      >
        {sincronizando ? 'Sincronizando...' : 'Sincronizar agora'}
      </button>
    </PopoverInfo>
  )
}
