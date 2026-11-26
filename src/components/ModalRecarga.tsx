import { useEffect, useId, useState, type FormEvent } from 'react'
import { formatBRL } from '../domain/money'

const ATALHOS_CREDITOS = [50, 100, 500] as const

export interface ModalRecargaProps {
  /** Nome da empresa que receberá os créditos. */
  nomeEmpresa: string
  /** Preço unitário de referência por crédito (em reais) para exibir prévia. */
  precoPorCredito: number
  /** Quantidade sugerida inicialmente no campo. Padrão: 100. */
  valorInicial?: number
  /** Bloqueia ações e fechamento enquanto a recarga está sendo persistida. */
  carregando?: boolean
  /** Chamado com a quantidade inteira positiva validada. */
  onConfirmar: (creditos: number) => void
  /** Chamado ao cancelar, clicar fora ou pressionar Escape. */
  onCancelar: () => void
}

// Modal de recarga de créditos para o Backoffice. Substitui window.prompt
// oferecendo atalhos rápidos, validação inline e prévia do valor em reais.
export function ModalRecarga({
  nomeEmpresa,
  precoPorCredito,
  valorInicial = 100,
  carregando = false,
  onConfirmar,
  onCancelar,
}: ModalRecargaProps) {
  const tituloId = useId()
  const inputId = useId()
  const [entrada, setEntrada] = useState(String(valorInicial))
  const [erro, setErro] = useState<string | null>(null)

  useEffect(() => {
    function aoPressionarTecla(e: KeyboardEvent) {
      if (e.key === 'Escape' && !carregando) {
        onCancelar()
      }
    }
    window.addEventListener('keydown', aoPressionarTecla)
    return () => window.removeEventListener('keydown', aoPressionarTecla)
  }, [carregando, onCancelar])

  const numero = Number(entrada.trim())
  const quantidadeValida = entrada.trim() !== '' && Number.isInteger(numero) && numero > 0

  function tentarCancelar() {
    if (!carregando) onCancelar()
  }

  function submeter(e: FormEvent) {
    e.preventDefault()
    if (carregando) return
    if (!quantidadeValida) {
      setErro('Informe um número inteiro de créditos maior que zero.')
      return
    }
    setErro(null)
    onConfirmar(numero)
  }

  return (
    <div
      className="modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby={tituloId}
      onClick={tentarCancelar}
    >
      <div className="modal-caixa" onClick={(e) => e.stopPropagation()}>
        <h2 id={tituloId} className="modal-titulo">
          Recarregar créditos
        </h2>
        <p className="modal-mensagem espaco-base-sm">
          Quantos créditos adicionar para <strong>{nomeEmpresa}</strong>?
        </p>

        <form onSubmit={submeter} noValidate>
          <div className="modal-atalhos" role="group" aria-label="Quantidades sugeridas">
            {ATALHOS_CREDITOS.map((qtd) => (
              <button
                key={qtd}
                type="button"
                className={`btn btn-secundario btn-compacto${entrada === String(qtd) ? ' btn-selecionado' : ''}`}
                onClick={() => {
                  setEntrada(String(qtd))
                  setErro(null)
                }}
                disabled={carregando}
              >
                +{qtd}
              </button>
            ))}
          </div>

          <div className="form-group">
            <label htmlFor={inputId}>Quantidade de créditos</label>
            <input
              id={inputId}
              value={entrada}
              onChange={(e) => {
                setEntrada(e.target.value)
                if (erro) setErro(null)
              }}
              inputMode="numeric"
              placeholder="Ex.: 100"
              autoFocus
              disabled={carregando}
            />
            {erro && (
              <div className="form-erro" role="alert">
                {erro}
              </div>
            )}
            {quantidadeValida && (
              <div className="prevstandalone">
                Valor de referência: <strong>{formatBRL(numero * precoPorCredito)}</strong>
              </div>
            )}
          </div>

          <div className="botoes">
            <button
              type="button"
              className="btn btn-secundario btn-bloco"
              onClick={tentarCancelar}
              disabled={carregando}
            >
              Cancelar
            </button>
            <button type="submit" className="btn btn-sucesso btn-bloco" disabled={carregando}>
              {carregando ? 'Adicionando...' : 'Confirmar recarga'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
