import { useEffect, useId } from 'react'

export type VarianteModal = 'primario' | 'perigo' | 'sucesso'

export interface ModalConfirmacaoProps {
  /** Título opcional exibido no topo do modal (associado via aria-labelledby). */
  titulo?: string
  /** Mensagem principal de explicação da ação a confirmar. */
  mensagem: string
  /** Rótulo do botão de confirmação. Padrão: "Continuar". */
  textoConfirmar?: string
  /** Rótulo do botão de cancelamento. Padrão: "Cancelar". */
  textoCancelar?: string
  /** Estilo visual do botão de confirmação. Padrão: "primario". */
  variante?: VarianteModal
  /** Quando true, desabilita ações e impede fechamento acidental durante operação assíncrona. */
  carregando?: boolean
  /** Callback disparado ao confirmar a ação. */
  onConfirmar: () => void
  /** Callback disparado ao cancelar, clicar fora ou pressionar Escape. */
  onCancelar: () => void
}

const CLASSE_VARIANTE: Record<VarianteModal, string> = {
  primario: 'btn-primario',
  perigo: 'btn-perigo',
  sucesso: 'btn-sucesso',
}

// Modal acessível de confirmação (overlay + caixa central).
// Suporta tecla Escape, variantes semânticas e bloqueio durante carregamento.
export function ModalConfirmacao({
  titulo,
  mensagem,
  textoConfirmar = 'Continuar',
  textoCancelar = 'Cancelar',
  variante = 'primario',
  carregando = false,
  onConfirmar,
  onCancelar,
}: ModalConfirmacaoProps) {
  const tituloId = useId()
  const mensagemId = useId()

  useEffect(() => {
    function aoPressionarTecla(e: KeyboardEvent) {
      if (e.key === 'Escape' && !carregando) {
        onCancelar()
      }
    }
    window.addEventListener('keydown', aoPressionarTecla)
    return () => window.removeEventListener('keydown', aoPressionarTecla)
  }, [carregando, onCancelar])

  function tentarCancelar() {
    if (!carregando) onCancelar()
  }

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titulo ? tituloId : undefined}
      aria-describedby={mensagemId}
      onClick={tentarCancelar}
    >
      <div className="modal-caixa" onClick={(e) => e.stopPropagation()}>
        {titulo && (
          <h2 id={tituloId} className="modal-titulo">
            {titulo}
          </h2>
        )}
        <p id={mensagemId} className="modal-mensagem">
          {mensagem}
        </p>
        <div className="botoes">
          <button
            type="button"
            className="btn btn-secundario btn-bloco"
            onClick={tentarCancelar}
            disabled={carregando}
          >
            {textoCancelar}
          </button>
          <button
            type="button"
            className={`btn ${CLASSE_VARIANTE[variante]} btn-bloco`}
            onClick={onConfirmar}
            disabled={carregando}
            autoFocus
          >
            {carregando ? 'Aguarde...' : textoConfirmar}
          </button>
        </div>
      </div>
    </div>
  )
}
