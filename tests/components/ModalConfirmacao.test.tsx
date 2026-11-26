import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ModalConfirmacao } from '../../src/components/ModalConfirmacao'

describe('ModalConfirmacao', () => {
  it('renderiza título, mensagem e textos customizados dos botões', () => {
    render(
      <ModalConfirmacao
        titulo="Remover usuário"
        mensagem="Tem certeza que deseja remover o acesso?"
        textoConfirmar="Remover"
        textoCancelar="Voltar"
        variante="perigo"
        onConfirmar={vi.fn()}
        onCancelar={vi.fn()}
      />,
    )

    const dialogo = screen.getByRole('dialog')
    expect(dialogo).toHaveAttribute('aria-modal', 'true')
    expect(screen.getByRole('heading', { name: 'Remover usuário' })).toBeInTheDocument()
    expect(screen.getByText('Tem certeza que deseja remover o acesso?')).toBeInTheDocument()

    const btnConfirmar = screen.getByRole('button', { name: 'Remover' })
    expect(btnConfirmar).toHaveClass('btn-perigo')
    expect(screen.getByRole('button', { name: 'Voltar' })).toBeInTheDocument()
  })

  it('dispara onConfirmar e onCancelar ao clicar nos botões', async () => {
    const user = userEvent.setup()
    const onConfirmar = vi.fn()
    const onCancelar = vi.fn()

    render(
      <ModalConfirmacao
        mensagem="Deseja continuar?"
        onConfirmar={onConfirmar}
        onCancelar={onCancelar}
      />,
    )

    await user.click(screen.getByRole('button', { name: 'Continuar' }))
    expect(onConfirmar).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onCancelar).toHaveBeenCalledTimes(1)
  })

  it('fecha ao clicar no overlay ou pressionar Escape', async () => {
    const user = userEvent.setup()
    const onCancelar = vi.fn()

    render(
      <ModalConfirmacao
        mensagem="Confirmar ação?"
        onConfirmar={vi.fn()}
        onCancelar={onCancelar}
      />,
    )

    await user.keyboard('{Escape}')
    expect(onCancelar).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('dialog'))
    expect(onCancelar).toHaveBeenCalledTimes(2)
  })

  it('bloqueia botões e fechamento por Escape/overlay durante carregamento', async () => {
    const user = userEvent.setup()
    const onConfirmar = vi.fn()
    const onCancelar = vi.fn()

    render(
      <ModalConfirmacao
        mensagem="Processando..."
        carregando
        onConfirmar={onConfirmar}
        onCancelar={onCancelar}
      />,
    )

    expect(screen.getByRole('button', { name: 'Aguarde...' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled()

    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('dialog'))

    expect(onConfirmar).not.toHaveBeenCalled()
    expect(onCancelar).not.toHaveBeenCalled()
  })
})
