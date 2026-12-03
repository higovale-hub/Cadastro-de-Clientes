import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { CriarConta } from '../../src/pages/CriarConta'

const mockAutoCadastrar = vi.fn()
const mockReavaliar = vi.fn()
const mockSair = vi.fn()

vi.mock('../../src/aws/empresas', () => ({
  autoCadastrarEmpresaPropria: (...args: unknown[]) => mockAutoCadastrar(...args),
}))

vi.mock('../../src/aws/auth', () => ({
  useAuth: () => ({
    email: 'novo@empresa.com',
    reavaliar: mockReavaliar,
    sair: mockSair,
  }),
}))

describe('CriarConta (SEC-02 — auto-cadastro travado no plano Grátis)', () => {
  beforeEach(() => {
    mockAutoCadastrar.mockReset().mockResolvedValue({ empresaId: 'emp-nova' })
    mockReavaliar.mockReset().mockResolvedValue(undefined)
    mockSair.mockReset()
  })

  it('não permite selecionar plano pago no auto-cadastro e chama autoCadastrarEmpresaPropria', async () => {
    const user = userEvent.setup()
    render(<CriarConta />)

    // Não há radio buttons para seleção de planos pagos
    expect(screen.queryAllByRole('radio')).toHaveLength(0)
    expect(screen.getByRole('button', { name: /Criar conta gratuita/i })).toBeInTheDocument()

    await user.type(screen.getByPlaceholderText(/Loja do João/i), 'Mercado Bairro')
    await user.click(screen.getByRole('button', { name: /Criar conta gratuita/i }))

    await waitFor(() => {
      expect(mockAutoCadastrar).toHaveBeenCalledWith({
        nomeEmpresa: 'Mercado Bairro',
        documento: '',
        emailAdmin: 'novo@empresa.com',
        nomeAdmin: '',
      })
    })
    expect(mockReavaliar).toHaveBeenCalledTimes(1)
  })
})
