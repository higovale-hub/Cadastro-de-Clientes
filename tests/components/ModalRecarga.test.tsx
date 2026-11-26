import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ModalRecarga } from '../../src/components/ModalRecarga'

describe('ModalRecarga', () => {
  it('exibe o nome da empresa e calcula o valor de referência em reais', async () => {
    const user = userEvent.setup()

    render(
      <ModalRecarga
        nomeEmpresa="Loja do João"
        precoPorCredito={0.25}
        valorInicial={100}
        onConfirmar={vi.fn()}
        onCancelar={vi.fn()}
      />,
    )

    expect(screen.getByText('Loja do João')).toBeInTheDocument()
    expect(screen.getByText(/25,00/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '+500' }))
    expect(screen.getByLabelText('Quantidade de créditos')).toHaveValue('500')
    expect(screen.getByText(/125,00/)).toBeInTheDocument()
  })

  it('valida valores inválidos e exibe alerta sem chamar onConfirmar', async () => {
    const user = userEvent.setup()
    const onConfirmar = vi.fn()

    render(
      <ModalRecarga
        nomeEmpresa="Loja do João"
        precoPorCredito={0.25}
        onConfirmar={onConfirmar}
        onCancelar={vi.fn()}
      />,
    )

    const input = screen.getByLabelText('Quantidade de créditos')
    await user.clear(input)
    await user.type(input, '0')
    await user.click(screen.getByRole('button', { name: 'Confirmar recarga' }))

    expect(screen.getByRole('alert')).toHaveTextContent(/maior que zero/i)
    expect(onConfirmar).not.toHaveBeenCalled()

    await user.clear(input)
    await user.type(input, '-10')
    await user.click(screen.getByRole('button', { name: 'Confirmar recarga' }))
    expect(onConfirmar).not.toHaveBeenCalled()
  })

  it('chama onConfirmar com número inteiro válido ao submeter', async () => {
    const user = userEvent.setup()
    const onConfirmar = vi.fn()

    render(
      <ModalRecarga
        nomeEmpresa="Loja do João"
        precoPorCredito={0.25}
        onConfirmar={onConfirmar}
        onCancelar={vi.fn()}
      />,
    )

    const input = screen.getByLabelText('Quantidade de créditos')
    await user.clear(input)
    await user.type(input, '250')
    await user.click(screen.getByRole('button', { name: 'Confirmar recarga' }))

    expect(onConfirmar).toHaveBeenCalledWith(250)
  })

  it('fecha ao clicar em cancelar ou pressionar Escape', async () => {
    const user = userEvent.setup()
    const onCancelar = vi.fn()

    render(
      <ModalRecarga
        nomeEmpresa="Loja do João"
        precoPorCredito={0.25}
        onConfirmar={vi.fn()}
        onCancelar={onCancelar}
      />,
    )

    await user.keyboard('{Escape}')
    expect(onCancelar).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onCancelar).toHaveBeenCalledTimes(2)
  })
})
