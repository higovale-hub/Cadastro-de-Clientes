import { describe, it, expect } from 'vitest'
import { validarCamposDivida } from '../src/domain/validacoesDivida'

describe('validarCamposDivida', () => {
  it('valida dados corretos no modo criação', () => {
    const res = validarCamposDivida({
      valorTexto: '1.200,50',
      numeroParcelasTexto: '4',
      diaVencimentoTexto: '10',
      primeiraData: '2026-12-10',
      modo: 'criacao',
    })

    expect(res.valido).toBe(true)
    expect(res.erros).toEqual({})
    expect(res.dados).toEqual({
      valor: 1200.5,
      numeroParcelas: 4,
      diaVencimento: 10,
      primeiraData: '2026-12-10',
    })
  })

  it('rejeita valor <= 0 e parcelas < 1 na criação', () => {
    const res = validarCamposDivida({
      valorTexto: '0,00',
      numeroParcelasTexto: '0',
      diaVencimentoTexto: '10',
      primeiraData: '2026-12-10',
      modo: 'criacao',
    })

    expect(res.valido).toBe(false)
    expect(res.erros.valor).toMatch(/maior que zero/i)
    expect(res.erros.numeroParcelas).toMatch(/a partir de 1/i)
  })

  it('permite 0 parcelas e valor 0 na edição para quitar o restante', () => {
    const res = validarCamposDivida({
      valorTexto: '0,00',
      numeroParcelasTexto: '0',
      diaVencimentoTexto: '8',
      primeiraData: '2026-12-08',
      modo: 'edicao',
    })

    expect(res.valido).toBe(true)
    expect(res.dados?.numeroParcelas).toBe(0)
    expect(res.dados?.valor).toBe(0)
  })

  it('rejeita dia de vencimento fora do intervalo 1..31 e data inválida', () => {
    const res = validarCamposDivida({
      valorTexto: '100,00',
      numeroParcelasTexto: '2',
      diaVencimentoTexto: '32',
      primeiraData: '2026-02-30',
      modo: 'criacao',
    })

    expect(res.valido).toBe(false)
    expect(res.erros.diaVencimento).toMatch(/entre 1 e 31/i)
    expect(res.erros.primeiraData).toMatch(/data válida/i)
  })

  it('rejeita número de parcelas decimal ou negativo', () => {
    const resDecimal = validarCamposDivida({
      valorTexto: '100,00',
      numeroParcelasTexto: '2.5',
      diaVencimentoTexto: '5',
      primeiraData: '2026-12-05',
      modo: 'criacao',
    })
    expect(resDecimal.valido).toBe(false)
    expect(resDecimal.erros.numeroParcelas).toBeDefined()

    const resNegativo = validarCamposDivida({
      valorTexto: '100,00',
      numeroParcelasTexto: '-1',
      diaVencimentoTexto: '5',
      primeiraData: '2026-12-05',
      modo: 'edicao',
    })
    expect(resNegativo.valido).toBe(false)
    expect(resNegativo.erros.numeroParcelas).toBeDefined()
  })
})
