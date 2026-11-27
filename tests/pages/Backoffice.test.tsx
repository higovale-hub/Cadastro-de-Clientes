import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { Backoffice } from '../../src/pages/Backoffice'
import type { SituacaoAuth } from '../../src/aws/auth'

const mockEntrarNoPainelEmpresa = vi.fn()
const mockListarEmpresasComResumo = vi.fn()
let mockSituacao: SituacaoAuth = 'super_admin'
let mockEhSuperAdmin = true

vi.mock('../../src/aws/auth', () => ({
  useAuth: () => ({
    situacao: mockSituacao,
    ehSuperAdmin: mockEhSuperAdmin,
    sair: vi.fn(),
    entrarNoPainelEmpresa: mockEntrarNoPainelEmpresa,
    voltarParaBackoffice: vi.fn(),
    empresaSimulada: null,
  }),
}))

vi.mock('../../src/aws/empresas', () => ({
  PRECO_REFERENCIA_POR_CREDITO: 1,
  listarEmpresasComResumo: () => mockListarEmpresasComResumo(),
  recarregarCreditos: vi.fn(),
}))

describe('Backoffice', () => {
  beforeEach(() => {
    mockSituacao = 'super_admin'
    mockEhSuperAdmin = true
    mockEntrarNoPainelEmpresa.mockReset().mockResolvedValue(undefined)
    mockListarEmpresasComResumo.mockReset().mockResolvedValue([
      {
        empresa: {
          id: 'emp-1',
          nome: 'Loja do João',
          documento: '12.345.678/0001-99',
          saldoCreditos: 50,
          criadoEm: '2026-01-01T00:00:00Z',
          atualizadoEm: '2026-01-01T00:00:00Z',
        },
        qtdUsuarios: 2,
        qtdClientes: 10,
      },
    ])
  })

  it('exibe botão "Acessar painel" para o super-admin e chama entrarNoPainelEmpresa ao clicar', async () => {
    const user = userEvent.setup()

    render(
      <MemoryRouter initialEntries={['/backoffice']}>
        <Routes>
          <Route path="/backoffice" element={<Backoffice />} />
          <Route path="/" element={<div>Painel Inicial</div>} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText('Loja do João')).toBeInTheDocument()
    const btnAcessar = screen.getByRole('button', { name: /Acessar painel/i })
    await user.click(btnAcessar)

    await waitFor(() => {
      expect(mockEntrarNoPainelEmpresa).toHaveBeenCalledWith('emp-1', 'Loja do João')
    })
  })

  it('redireciona usuários comuns que não são super_admin para a raiz', () => {
    mockSituacao = 'autorizado'
    mockEhSuperAdmin = false

    render(
      <MemoryRouter initialEntries={['/backoffice']}>
        <Routes>
          <Route path="/backoffice" element={<Backoffice />} />
          <Route path="/" element={<div>Painel da Empresa</div>} />
        </Routes>
      </MemoryRouter>,
    )

    expect(screen.getByText('Painel da Empresa')).toBeInTheDocument()
  })
})
