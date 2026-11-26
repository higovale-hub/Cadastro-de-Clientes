import { useEffect, useState } from 'react'
import { PopoverInfo } from './PopoverInfo'

// Indicador de conexão. Reflete online/offline do navegador com detalhes em popover.
export function StatusConexao() {
  const [online, setOnline] = useState<boolean>(navigator.onLine)

  useEffect(() => {
    const on = () => setOnline(true)
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])

  return (
    <PopoverInfo
      classeGatilho={`status-conexao ${online ? 'online' : ''}`.trim()}
      rotuloGatilho={`Conexão: ${online ? 'Online' : 'Offline'}`}
      gatilho={
        <>
          <span className="ponto" />
          <span className="status-texto">{online ? 'Online' : 'Offline'}</span>
        </>
      }
    >
      <span className="tooltip-titulo">Conexão</span>
      <span className="tooltip-linha">
        <span>Estado</span>
        <strong>{online ? 'Online' : 'Offline'}</strong>
      </span>
      <span className="tooltip-nota">
        {online
          ? 'Você está conectado à internet.'
          : 'Sem internet. O app continua funcionando e os dados ficam salvos no dispositivo.'}
      </span>
    </PopoverInfo>
  )
}
