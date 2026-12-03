import { describe, it, expect } from 'vitest'
import {
  avaliarStatusAssinatura,
  calcularMrrEstimado,
  calcularNovaValidadeAssinatura,
  normalizarPlanoEmpresa,
  podeAdicionarUsuario,
  podeCadastrarCliente,
  podeCadastrarDivida,
  podeUsarCadastroEmLote,
} from '../src/domain/planos'

describe('planos e assinatura mensal (US-01 / US-02)', () => {
  it('trata empresas legadas sem campo plano como essencial ativa (retrocompatibilidade)', () => {
    expect(normalizarPlanoEmpresa({})).toBe('essencial')
    expect(avaliarStatusAssinatura({}, '2026-06-01')).toBe('ativa')
    expect(podeCadastrarCliente({}, 500, '2026-06-01').permitido).toBe(true)
  })

  it('calcula status ativa, carência (até 5 dias) e suspensa (após 5 dias)', () => {
    const emp = { plano: 'essencial' as const, assinaturaValidaAte: '2026-06-10' }
    expect(avaliarStatusAssinatura(emp, '2026-06-10')).toBe('ativa')
    expect(avaliarStatusAssinatura(emp, '2026-06-11')).toBe('carencia')
    expect(avaliarStatusAssinatura(emp, '2026-06-15')).toBe('carencia')
    expect(avaliarStatusAssinatura(emp, '2026-06-16')).toBe('suspensa')
  })

  it('respeita limites do plano Grátis (15 clientes, 1 usuário, sem lote e sem recorrente)', () => {
    const emp = { plano: 'gratis' as const, statusAssinatura: 'ativa' as const }
    expect(podeCadastrarCliente(emp, 14).permitido).toBe(true)

    const bloqueioCliente = podeCadastrarCliente(emp, 15)
    expect(bloqueioCliente.permitido).toBe(false)
    expect(bloqueioCliente.codigo).toBe('limite_plano')
    expect(bloqueioCliente.motivo).toMatch(/upgrade/i)

    expect(podeUsarCadastroEmLote(emp).permitido).toBe(false)
    expect(podeAdicionarUsuario(emp, 1).permitido).toBe(false)
    expect(podeCadastrarDivida(emp, '2026-06-01', false).permitido).toBe(true)
    expect(podeCadastrarDivida(emp, '2026-06-01', true).permitido).toBe(false)
  })

  it('bloqueia novos cadastros de cliente, dívida, lote e usuário quando assinatura está suspensa', () => {
    const suspensa = {
      plano: 'profissional' as const,
      statusAssinatura: 'suspensa' as const,
      assinaturaValidaAte: '2026-05-01',
    }
    expect(podeCadastrarCliente(suspensa, 0, '2026-06-01').codigo).toBe('assinatura_suspensa')
    expect(podeCadastrarDivida(suspensa, '2026-06-01').codigo).toBe('assinatura_suspensa')
    expect(podeUsarCadastroEmLote(suspensa, '2026-06-01').codigo).toBe('assinatura_suspensa')
    expect(podeAdicionarUsuario(suspensa, 0, '2026-06-01').codigo).toBe('assinatura_suspensa')
  })

  it('calcula nova validade de assinatura a partir de hoje ou estendendo validade futura', () => {
    expect(calcularNovaValidadeAssinatura('2026-05-01', 30, '2026-06-01')).toBe('2026-07-01')
    expect(calcularNovaValidadeAssinatura('2026-06-15', 30, '2026-06-01')).toBe('2026-07-15')
  })

  it('calcula MRR estimado somando apenas assinaturas ativas', () => {
    const mrr = calcularMrrEstimado(
      [
        { plano: 'gratis', statusAssinatura: 'ativa', valorMensal: 0 },
        { plano: 'essencial', statusAssinatura: 'ativa', assinaturaValidaAte: '2026-07-01' },
        { plano: 'profissional', statusAssinatura: 'ativa', assinaturaValidaAte: '2026-07-01' },
        { plano: 'profissional', statusAssinatura: 'suspensa', assinaturaValidaAte: '2026-05-01' },
      ],
      '2026-06-15',
    )
    expect(mrr).toBeCloseTo(89.8, 2)
  })
})
