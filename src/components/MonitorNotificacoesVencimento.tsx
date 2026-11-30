import { useEffect, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { listarVencimentosHoje } from '../db/repo'
import { obterEmpresaAtivaId } from '../db/tenant'
import { todayISO } from '../domain/dates'
import { verificarENotificarVencimentosHoje } from '../services/notificacoes'

const INTERVALO_CHECAGEM_MS = 15 * 60 * 1000 // 15 minutos

/**
 * Monitora os vencimentos do dia em segundo plano enquanto o app está aberto
 * e dispara a notificação nativa (sem duplicar no mesmo dia) quando há
 * permissão concedida.
 */
export function MonitorNotificacoesVencimento() {
  const [hoje, setHoje] = useState(() => todayISO())
  const itens = useLiveQuery(() => listarVencimentosHoje(hoje), [hoje], [])

  useEffect(() => {
    function atualizarDiaSeMudou() {
      const atual = todayISO()
      setHoje((prev) => (prev === atual ? prev : atual))
    }

    function aoMudarVisibilidade() {
      if (document.visibilityState === 'visible') {
        atualizarDiaSeMudou()
      }
    }

    const timer = window.setInterval(atualizarDiaSeMudou, INTERVALO_CHECAGEM_MS)
    document.addEventListener('visibilitychange', aoMudarVisibilidade)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', aoMudarVisibilidade)
    }
  }, [])

  useEffect(() => {
    if (!itens || itens.length === 0) return
    const empresaId = obterEmpresaAtivaId()
    if (!empresaId) return
    void verificarENotificarVencimentosHoje(empresaId, itens, hoje)
  }, [itens, hoje])

  return null
}
