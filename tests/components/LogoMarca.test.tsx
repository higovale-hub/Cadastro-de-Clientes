import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { LogoMarca } from '../../src/components/LogoMarca'

describe('LogoMarca', () => {
  it('renderiza SVG vetorial decorativo por padrão com tamanho 32', () => {
    const { container } = render(<LogoMarca />)
    const svg = container.querySelector('svg')
    expect(svg).not.toBeNull()
    expect(svg).toHaveAttribute('width', '32')
    expect(svg).toHaveAttribute('height', '32')
    expect(svg).toHaveAttribute('aria-hidden', 'true')
  })

  it('respeita tamanho customizado e papel acessível quando label é informado', () => {
    render(<LogoMarca size={72} label="Logo Controle de Clientes" />)
    const img = screen.getByRole('img', { name: 'Logo Controle de Clientes' })
    expect(img).toHaveAttribute('width', '72')
    expect(img).toHaveAttribute('height', '72')
    expect(img).not.toHaveAttribute('aria-hidden')
  })

  it('gera IDs de gradiente únicos quando renderizado múltiplas vezes na mesma tela', () => {
    const { container } = render(
      <>
        <LogoMarca size={30} />
        <LogoMarca size={72} />
      </>,
    )
    const gradientes = Array.from(container.querySelectorAll('linearGradient')).map((g) => g.id)
    expect(new Set(gradientes).size).toBe(gradientes.length)
  })
})
