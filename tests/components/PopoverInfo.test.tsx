import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { PopoverInfo } from '../../src/components/PopoverInfo'

describe('PopoverInfo', () => {
  it('inicia fechado e alterna visibilidade ao clicar no gatilho', async () => {
    const user = userEvent.setup()

    render(
      <PopoverInfo gatilho="Detalhes" rotuloGatilho="Ver detalhes">
        <span>Conteúdo do popover</span>
      </PopoverInfo>,
    )

    const gatilho = screen.getByRole('button', { name: 'Ver detalhes' })
    expect(gatilho).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('Conteúdo do popover')).not.toBeInTheDocument()

    await user.click(gatilho)
    expect(gatilho).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('Conteúdo do popover')).toBeInTheDocument()

    await user.click(gatilho)
    expect(gatilho).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('Conteúdo do popover')).not.toBeInTheDocument()
  })

  it('fecha ao clicar fora ou pressionar Escape', async () => {
    const user = userEvent.setup()

    render(
      <div>
        <PopoverInfo gatilho="Info" rotuloGatilho="Abrir info">
          <span>Painel aberto</span>
        </PopoverInfo>
        <button type="button">Fora</button>
      </div>,
    )

    const gatilho = screen.getByRole('button', { name: 'Abrir info' })

    // Abre e fecha com Escape
    await user.click(gatilho)
    expect(screen.getByText('Painel aberto')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByText('Painel aberto')).not.toBeInTheDocument()

    // Abre e fecha clicando fora
    await user.click(gatilho)
    expect(screen.getByText('Painel aberto')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Fora' }))
    expect(screen.queryByText('Painel aberto')).not.toBeInTheDocument()
  })
})
