import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import App from '../../src/App'

vi.mock('../../src/aws/auth', () => ({
  useAuth: () => ({
    situacao: 'offline',
    email: null,
    papel: null,
    empresaId: null,
    ehSuperAdmin: false,
    ehAdminEmpresa: false,
    entrarComGoogle: vi.fn(),
    sair: vi.fn(),
    reavaliar: vi.fn(),
  }),
}))

describe('App — fallback de RotasEmpresa', () => {
  it('redireciona rotas desconhecidas para a tela inicial em vez de exibir tela em branco', () => {
    render(
      <MemoryRouter initialEntries={['/rota-que-nao-existe']}>
        <App />
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { name: 'Controle de Clientes' })).toBeInTheDocument()
    expect(screen.getByText('Cadastrar novo cliente')).toBeInTheDocument()
  })
})
