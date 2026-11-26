import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Icone, NOMES_ICONES } from '../../src/components/Icones'

describe('Icone', () => {
  it('renderiza todos os ícones do catálogo como SVG decorativo por padrão', () => {
    for (const nome of NOMES_ICONES) {
      const { container, unmount } = render(<Icone nome={nome} />)
      const svg = container.querySelector('svg')
      expect(svg, `Ícone "${nome}" deveria renderizar <svg>`).not.toBeNull()
      expect(svg).toHaveAttribute('aria-hidden', 'true')
      expect(svg).toHaveAttribute('width', '18')
      expect(svg).toHaveAttribute('height', '18')
      unmount()
    }
  })

  it('respeita tamanho customizado e papel acessível quando label é informado', () => {
    render(<Icone nome="alerta" size={24} label="Aviso de saldo baixo" />)
    const img = screen.getByRole('img', { name: 'Aviso de saldo baixo' })
    expect(img).toHaveAttribute('width', '24')
    expect(img).toHaveAttribute('height', '24')
    expect(img).not.toHaveAttribute('aria-hidden')
  })
})
