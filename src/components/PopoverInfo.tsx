import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

export interface PopoverInfoProps {
  /** Conteúdo visual exibido dentro do botão gatilho. */
  gatilho: ReactNode
  /** Classe CSS aplicada ao botão gatilho (ex.: "selo-saldo" ou "status-conexao online"). */
  classeGatilho?: string
  /** Rótulo acessível (aria-label) do botão gatilho. */
  rotuloGatilho: string
  /** Conteúdo exibido dentro do painel quando aberto. */
  children: ReactNode
  /** Alinhamento horizontal do painel em relação ao gatilho. Padrão: "direita". */
  alinhamento?: 'direita' | 'esquerda'
}

// Popover informativo acionado por clique/toque (em vez de depender apenas de hover),
// com suporte a fechamento por clique fora e tecla Escape.
export function PopoverInfo({
  gatilho,
  classeGatilho = '',
  rotuloGatilho,
  children,
  alinhamento = 'direita',
}: PopoverInfoProps) {
  const [aberto, setAberto] = useState(false)
  const painelId = useId()
  const containerRef = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (!aberto) return

    function aoClicarFora(e: PointerEvent | MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setAberto(false)
      }
    }

    function aoPressionarTecla(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setAberto(false)
      }
    }

    document.addEventListener('pointerdown', aoClicarFora)
    window.addEventListener('keydown', aoPressionarTecla)
    return () => {
      document.removeEventListener('pointerdown', aoClicarFora)
      window.removeEventListener('keydown', aoPressionarTecla)
    }
  }, [aberto])

  return (
    <span ref={containerRef} className="popover-container">
      <button
        type="button"
        className={`popover-gatilho ${classeGatilho}`.trim()}
        aria-label={rotuloGatilho}
        aria-expanded={aberto}
        aria-controls={painelId}
        onClick={() => setAberto((v) => !v)}
      >
        {gatilho}
      </button>

      {aberto && (
        <div
          id={painelId}
          role="region"
          aria-label={rotuloGatilho}
          className={`popover-painel popover-${alinhamento}`}
        >
          {children}
        </div>
      )}
    </span>
  )
}
