import { describe, it, expect } from 'vitest'
import {
  mascararTelefone,
  mascararDocumento,
  detectarTipoDocumento,
  rotuloTipoDocumento,
} from '../src/domain/mascaras'

describe('mascararTelefone', () => {
  it('formata celular (11 dígitos)', () => {
    expect(mascararTelefone('11990000000')).toBe('(11) 99000-0000')
  })

  it('formata fixo (10 dígitos)', () => {
    expect(mascararTelefone('1130000000')).toBe('(11) 3000-0000')
  })

  it('formata progressivamente e ignora não-dígitos', () => {
    expect(mascararTelefone('11')).toBe('(11')
    expect(mascararTelefone('119')).toBe('(11) 9')
    expect(mascararTelefone('abc11def9900')).toBe('(11) 9900')
  })

  it('limita a 11 dígitos', () => {
    expect(mascararTelefone('11990000000999')).toBe('(11) 99000-0000')
  })
})

describe('detectarTipoDocumento', () => {
  it('CPF até 11 dígitos, CNPJ acima', () => {
    expect(detectarTipoDocumento('')).toBe('indefinido')
    expect(detectarTipoDocumento('123')).toBe('cpf')
    expect(detectarTipoDocumento('12345678900')).toBe('cpf') // 11
    expect(detectarTipoDocumento('123456789012')).toBe('cnpj') // 12
    expect(detectarTipoDocumento('12345678000199')).toBe('cnpj') // 14
  })
})

describe('mascararDocumento', () => {
  it('formata CPF', () => {
    expect(mascararDocumento('12345678900')).toBe('123.456.789-00')
    expect(mascararDocumento('123456')).toBe('123.456')
  })

  it('formata CNPJ', () => {
    expect(mascararDocumento('12345678000199')).toBe('12.345.678/0001-99')
  })

  it('ignora não-dígitos e limita a 14', () => {
    expect(mascararDocumento('12.345.678/0001-99extra')).toBe('12.345.678/0001-99')
  })
})

describe('rotuloTipoDocumento', () => {
  it('retorna rótulo amigável', () => {
    expect(rotuloTipoDocumento('')).toBe('')
    expect(rotuloTipoDocumento('12345678900')).toBe('CPF')
    expect(rotuloTipoDocumento('12345678000199')).toBe('CNPJ')
  })
})

describe('mascararMoedaBRL, formatarNumeroMoedaInput e parseMoedaBRL', () => {
  it('formata digitação progressiva como moeda brasileira', async () => {
    const { mascararMoedaBRL } = await import('../src/domain/mascaras')
    expect(mascararMoedaBRL('')).toBe('')
    expect(mascararMoedaBRL('5')).toBe('0,05')
    expect(mascararMoedaBRL('50')).toBe('0,50')
    expect(mascararMoedaBRL('10000')).toBe('100,00')
    expect(mascararMoedaBRL('123456')).toBe('1.234,56')
    expect(mascararMoedaBRL('R$ 1.234,56abc')).toBe('1.234,56')
  })

  it('formata valor numérico para preenchimento inicial de input', async () => {
    const { formatarNumeroMoedaInput } = await import('../src/domain/mascaras')
    expect(formatarNumeroMoedaInput(0)).toBe('0,00')
    expect(formatarNumeroMoedaInput(200)).toBe('200,00')
    expect(formatarNumeroMoedaInput(1234.5)).toBe('1.234,50')
    expect(formatarNumeroMoedaInput(-10)).toBe('')
  })

  it('converte textos monetários variados em número de reais', async () => {
    const { parseMoedaBRL } = await import('../src/domain/mascaras')
    expect(parseMoedaBRL('100,00')).toBe(100)
    expect(parseMoedaBRL('1.234,56')).toBe(1234.56)
    expect(parseMoedaBRL('R$ 50,25')).toBe(50.25)
    expect(parseMoedaBRL('0,00')).toBe(0)
    expect(parseMoedaBRL('99.90')).toBe(99.9)
    expect(Number.isNaN(parseMoedaBRL(''))).toBe(true)
    expect(Number.isNaN(parseMoedaBRL('abc'))).toBe(true)
  })
})
