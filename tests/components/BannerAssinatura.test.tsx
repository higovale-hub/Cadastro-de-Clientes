import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import type { Empresa } from '../../src/db/types'

let mockSituacao = 'autorizado'
let mockEmpresa: Empresa | undefined = undefined

vi.mock('../../src/aws/auth', () => ({
  useAuth: () => ({ situacao: mockSituacao }),
}))

vi.mock('dexie-react-hooks', () => ({
  useLiveQuery: () => mockEmpresa,
}))

import { BannerAssinatura } from '../../src/components/BannerAssinatura'

describe('BannerAssinatura', () => {
  beforeEach(() => {
    mockSituacao = 'autorizado'
    mockEmpresa = undefined
  })

  it('não renderiza nada quando a assinatura está ativa', () => {
    mockEmpresa = {
      id: 'emp-1',
      nome: 'Loja A',
      plano: 'essencial',
      statusAssinatura: 'ativa',
      assinaturaValidaAte: '2099-12-31',
      saldoCreditos: 0,
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-01T00:00:00Z',
      syncStatus: 'sincronizado',
    }
    const { container } = render(<BannerAssinatura />)
    expect(container).toBeEmptyDOMElement()
  })

  it('exibe alerta de modo somente leitura quando assinatura está suspensa', () => {
    mockEmpresa = {
      id: 'emp-1',
      nome: 'Loja A',
      plano: 'essencial',
      statusAssinatura: 'suspensa',
      saldoCreditos: 0,
      criadoEm: '2026-01-01T00:00:00Z',
      atualizadoEm: '2026-01-01T00:00:00Z',
      syncStatus: 'sincronizado',
    }
    render(<BannerAssinatura />)
    expect(screen.getByRole('alert')).toHaveTextContent(/Assinatura suspensa/i)
    expect(screen.getByRole('alert')).toHaveTextContent(/modo somente leitura/i)
  })
})
