import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FormularioDivida } from '../../src/components/FormularioDivida'

describe('FormularioDivida', () => {
  it('exibe mensagens de erro explícitas ao tentar enviar com campos inválidos', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()

    render(
      <FormularioDivida
        modo="criacao"
        textoBotao="Salvar dívida"
        onSubmit={onSubmit}
      />,
    )

    // Valor vazio por padrão; dia inválido
    const inputDia = screen.getByLabelText(/Dia de vencimento/i)
    await user.clear(inputDia)
    await user.type(inputDia, '40')

    await user.click(screen.getByRole('button', { name: 'Salvar dívida' }))

    expect(screen.getByText(/valor total maior que zero/i)).toBeInTheDocument()
    expect(screen.getByText(/entre 1 e 31/i)).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('aplica máscara BRL, renderiza prévia das parcelas e envia valores convertidos', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()

    render(
      <FormularioDivida
        modo="criacao"
        inicial={{ primeiraData: '2026-12-10', diaVencimento: 10 }}
        textoBotao="Salvar dívida"
        onSubmit={onSubmit}
      />,
    )

    await user.type(screen.getByLabelText(/Descrição/i), 'Compra loja')
    const inputValor = screen.getByLabelText(/Valor total/i)
    await user.type(inputValor, '30000')
    expect(inputValor).toHaveValue('300,00')

    const inputParcelas = screen.getByLabelText(/Nº de parcelas/i)
    await user.clear(inputParcelas)
    await user.type(inputParcelas, '3')

    expect(screen.getByText('Prévia das parcelas (3)')).toBeInTheDocument()
    expect(screen.getByText('#1')).toBeInTheDocument()
    expect(screen.getByText('#3')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Salvar dívida' }))

    expect(onSubmit).toHaveBeenCalledWith({
      descricao: 'Compra loja',
      valor: 300,
      numeroParcelas: 3,
      diaVencimento: 10,
      primeiraData: '2026-12-10',
      recorrente: false,
    })
  })

  it('desabilita o campo de parcelas e sincroniza o dia ao marcar mensalidade recorrente', async () => {
    const user = userEvent.setup()
    const onSubmit = vi.fn()

    render(
      <FormularioDivida
        modo="criacao"
        inicial={{ primeiraData: '2026-05-10', diaVencimento: 10 }}
        textoBotao="Salvar dívida"
        onSubmit={onSubmit}
      />,
    )

    const inputParcelas = screen.getByLabelText(/Nº de parcelas/i)
    expect(inputParcelas).toBeEnabled()

    await user.click(screen.getByLabelText(/Mensalidade recorrente/i))
    expect(inputParcelas).toBeDisabled()
    expect(screen.getByLabelText(/Valor da mensalidade/i)).toBeInTheDocument()

    const inputData = screen.getByLabelText(/^Data de vencimento/i)
    await user.clear(inputData)
    await user.type(inputData, '2026-05-22')
    expect(screen.getByLabelText(/Dia de vencimento/i)).toHaveValue('22')

    await user.type(screen.getByLabelText(/Valor da mensalidade/i), '9990')
    expect(screen.getByText('Prévia da mensalidade recorrente')).toBeInTheDocument()
    expect(screen.getByText(/22\/06\/2026/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Salvar dívida' }))

    expect(onSubmit).toHaveBeenCalledWith({
      descricao: '',
      valor: 99.9,
      numeroParcelas: 1,
      diaVencimento: 22,
      primeiraData: '2026-05-22',
      recorrente: true,
    })
  })

  it('no modo edição numera parcelas abertas a partir de numeroInicialParcela', () => {
    render(
      <FormularioDivida
        modo="edicao"
        inicial={{
          descricao: 'Renegociação',
          valor: 200,
          numeroParcelas: 2,
          diaVencimento: 15,
          primeiraData: '2026-12-15',
        }}
        numeroInicialParcela={4}
        textoBotao="Salvar alterações"
        onSubmit={vi.fn()}
      />,
    )

    expect(screen.getByText('Novas parcelas em aberto (2)')).toBeInTheDocument()
    expect(screen.getByText('#4')).toBeInTheDocument()
    expect(screen.getByText('#5')).toBeInTheDocument()
  })
})
