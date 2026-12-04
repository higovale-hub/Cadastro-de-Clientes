import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { PaginaCliente } from '../../src/pages/PaginaCliente'
import type { Cliente } from '../../src/db/types'

const { mockNavigate, mockClienteRef } = vi.hoisted(() => ({
  mockNavigate: vi.fn(),
  mockClienteRef: { current: null as Cliente | null },
}))

vi.mock('react-router-dom', async () => {
  const atual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return {
    ...atual,
    useNavigate: () => mockNavigate,
  }
})

vi.mock('dexie-react-hooks', () => ({
  useLiveQuery: (fn: () => unknown) => {
    const src = fn.toString()
    if (src.includes('db.clientes.get')) return mockClienteRef.current
    if (src.includes('listarDividasDoCliente')) return []
    return []
  },
}))

vi.mock('../../src/aws/auth', () => ({
  useAuth: () => ({
    situacao: 'offline',
    ehAdminEmpresa: true,
    ehSuperAdmin: false,
    empresaSimulada: null,
    sair: vi.fn(),
    voltarParaBackoffice: vi.fn(),
  }),
}))

describe('PaginaCliente — atalho Extrato / PDF', () => {
  beforeEach(() => {
    mockNavigate.mockReset()
    mockClienteRef.current = {
      id: 'cli-99',
      empresaId: 'emp-1',
      nomeCompleto: 'Lucas Ferreira',
      nomeBusca: 'lucas ferreira',
      telefone: '11999991111',
      criadoEm: '2026-01-01T10:00:00.000Z',
      atualizadoEm: '2026-01-01T10:00:00.000Z',
      syncStatus: 'local',
    }
  })

  it('navega para o Extrato Individual do cliente ao clicar em "Extrato / PDF"', async () => {
    const user = userEvent.setup()

    render(
      <MemoryRouter initialEntries={['/clientes/cli-99']}>
        <Routes>
          <Route path="/clientes/:clienteId" element={<PaginaCliente />} />
        </Routes>
      </MemoryRouter>,
    )

    const btn = screen.getByRole('button', { name: /Extrato \/ PDF/i })
    await user.click(btn)
    expect(mockNavigate).toHaveBeenCalledWith('/relatorios?aba=extrato&clienteId=cli-99')
  })
})
