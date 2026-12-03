import { useEffect, useId, useState } from 'react'
import type { EmpresaRemota } from '../aws/adapters/types'
import { formatBRL } from '../domain/money'
import {
  avaliarStatusAssinatura,
  LISTA_PLANOS,
  normalizarPlanoEmpresa,
  type PlanoEmpresa,
  type StatusAssinatura,
} from '../domain/planos'

export interface ModalAssinaturaProps {
  empresa: EmpresaRemota
  carregando?: boolean
  onCancelar: () => void
  onSalvar: (dados: {
    plano: PlanoEmpresa
    statusAssinatura: StatusAssinatura
    assinaturaValidaAte: string | null
  }) => void
  onRenovar: (dias: 30 | 365, plano: PlanoEmpresa) => void
}

/**
 * Modal do Backoffice para configurar plano, status e validade da assinatura
 * de uma empresa ou renovar rapidamente por +30 dias / +12 meses.
 */
export function ModalAssinatura({
  empresa,
  carregando = false,
  onCancelar,
  onSalvar,
  onRenovar,
}: ModalAssinaturaProps) {
  const tituloId = useId()
  const planoId = useId()
  const statusId = useId()
  const validadeId = useId()

  const [plano, setPlano] = useState<PlanoEmpresa>(() => normalizarPlanoEmpresa(empresa))
  const [status, setStatus] = useState<StatusAssinatura>(() => avaliarStatusAssinatura(empresa))
  const [validade, setValidade] = useState<string>(empresa.assinaturaValidaAte ?? '')

  useEffect(() => {
    function aoPressionarTecla(e: KeyboardEvent) {
      if (e.key === 'Escape' && !carregando) {
        onCancelar()
      }
    }
    window.addEventListener('keydown', aoPressionarTecla)
    return () => window.removeEventListener('keydown', aoPressionarTecla)
  }, [carregando, onCancelar])

  const ehGratis = plano === 'gratis'

  function submeter(e: React.FormEvent) {
    e.preventDefault()
    onSalvar({
      plano,
      statusAssinatura: ehGratis ? 'ativa' : status,
      assinaturaValidaAte: ehGratis ? null : validade.trim() || null,
    })
  }

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby={tituloId}
      onClick={(e) => {
        if (e.target === e.currentTarget && !carregando) onCancelar()
      }}
    >
      <form className="modal-caixa" onSubmit={submeter}>
        <h2 id={tituloId} className="modal-titulo">
          Plano e assinatura · {empresa.nome}
        </h2>

        {!ehGratis && (
          <div className="modal-atalhos">
            <button
              type="button"
              className="btn btn-sucesso btn-compacto btn-bloco"
              disabled={carregando}
              onClick={() => onRenovar(30, plano)}
            >
              Renovar +30 dias
            </button>
            <button
              type="button"
              className="btn btn-secundario btn-compacto btn-bloco"
              disabled={carregando}
              onClick={() => onRenovar(365, plano)}
            >
              Renovar +12 meses
            </button>
          </div>
        )}

        <div className="form-group">
          <label htmlFor={planoId}>Plano</label>
          <select
            id={planoId}
            value={plano}
            disabled={carregando}
            onChange={(e) => setPlano(e.target.value as PlanoEmpresa)}
          >
            {LISTA_PLANOS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nome} ({p.valorMensal === 0 ? 'Grátis' : `${formatBRL(p.valorMensal)}/mês`})
              </option>
            ))}
          </select>
        </div>

        {!ehGratis && (
          <>
            <div className="form-group">
              <label htmlFor={statusId}>Status da assinatura</label>
              <select
                id={statusId}
                value={status}
                disabled={carregando}
                onChange={(e) => setStatus(e.target.value as StatusAssinatura)}
              >
                <option value="ativa">Ativa</option>
                <option value="carencia">Em carência</option>
                <option value="suspensa">Suspensa (somente leitura)</option>
              </select>
            </div>

            <div className="form-group">
              <label htmlFor={validadeId}>Válida até</label>
              <input
                id={validadeId}
                type="date"
                value={validade}
                disabled={carregando}
                onChange={(e) => setValidade(e.target.value)}
              />
            </div>
          </>
        )}

        <div className="botoes">
          <button
            type="button"
            className="btn btn-secundario btn-bloco"
            disabled={carregando}
            onClick={onCancelar}
          >
            Cancelar
          </button>
          <button type="submit" className="btn btn-primario btn-bloco" disabled={carregando}>
            {carregando ? 'Salvando...' : 'Salvar alterações'}
          </button>
        </div>
      </form>
    </div>
  )
}
