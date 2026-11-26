import { apenasDigitos } from './text'

// Máscaras de entrada para telefone e documento (padrões brasileiros).
// As funções são "progressivas": formatam conforme o usuário digita,
// aceitando entradas parciais sem travar a digitação.

// ---------- Telefone ----------

// Formata telefone brasileiro:
// - até 10 dígitos  -> (11) 3000-0000  (fixo)
// - 11 dígitos      -> (11) 90000-0000 (celular)
// Limita a 11 dígitos.
export function mascararTelefone(valor: string): string {
  const d = apenasDigitos(valor).slice(0, 11)
  if (d.length === 0) return ''
  if (d.length <= 2) return `(${d}`
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`
  if (d.length <= 10) {
    // fixo: (XX) XXXX-XXXX
    return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  }
  // celular: (XX) XXXXX-XXXX
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
}

// ---------- Documento (CPF / CNPJ) ----------

export type TipoDocumento = 'cpf' | 'cnpj' | 'indefinido'

// Detecta o tipo pelo número de dígitos:
// - até 11 dígitos  -> tende a CPF
// - 12 a 14 dígitos -> tende a CNPJ
// - vazio           -> indefinido
export function detectarTipoDocumento(valor: string): TipoDocumento {
  const d = apenasDigitos(valor)
  if (d.length === 0) return 'indefinido'
  if (d.length <= 11) return 'cpf'
  return 'cnpj'
}

function mascararCPF(d: string): string {
  // 000.000.000-00
  const p = d.slice(0, 11)
  if (p.length <= 3) return p
  if (p.length <= 6) return `${p.slice(0, 3)}.${p.slice(3)}`
  if (p.length <= 9) return `${p.slice(0, 3)}.${p.slice(3, 6)}.${p.slice(6)}`
  return `${p.slice(0, 3)}.${p.slice(3, 6)}.${p.slice(6, 9)}-${p.slice(9)}`
}

function mascararCNPJ(d: string): string {
  // 00.000.000/0000-00
  const p = d.slice(0, 14)
  if (p.length <= 2) return p
  if (p.length <= 5) return `${p.slice(0, 2)}.${p.slice(2)}`
  if (p.length <= 8) return `${p.slice(0, 2)}.${p.slice(2, 5)}.${p.slice(5)}`
  if (p.length <= 12) return `${p.slice(0, 2)}.${p.slice(2, 5)}.${p.slice(5, 8)}/${p.slice(8)}`
  return `${p.slice(0, 2)}.${p.slice(2, 5)}.${p.slice(5, 8)}/${p.slice(8, 12)}-${p.slice(12)}`
}

// Formata o documento no padrão do tipo detectado (CPF ou CNPJ).
// Limita a 14 dígitos (tamanho do CNPJ).
export function mascararDocumento(valor: string): string {
  const d = apenasDigitos(valor).slice(0, 14)
  if (d.length === 0) return ''
  return detectarTipoDocumento(d) === 'cnpj' ? mascararCNPJ(d) : mascararCPF(d)
}

// Rótulo amigável do tipo detectado (para exibir ao lado do campo).
export function rotuloTipoDocumento(valor: string): string {
  const tipo = detectarTipoDocumento(valor)
  if (tipo === 'cpf') return 'CPF'
  if (tipo === 'cnpj') return 'CNPJ'
  return ''
}

// ---------- Moeda (Real brasileiro) ----------

const formatadorSemSimbolo = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

// Formata entrada digitada progressivamente como moeda brasileira (sem "R$"):
// - "5"       -> "0,05"
// - "10000"   -> "100,00"
// - "123456"  -> "1.234,56"
// - ""        -> ""
export function mascararMoedaBRL(valor: string): string {
  const d = apenasDigitos(valor).slice(0, 12)
  if (d.length === 0) return ''
  const centavos = parseInt(d, 10)
  return formatadorSemSimbolo.format(centavos / 100)
}

// Formata um valor numérico em reais para exibição em campos de input (ex.: 1234.5 -> "1.234,50").
export function formatarNumeroMoedaInput(reais: number): string {
  if (!Number.isFinite(reais) || reais < 0) return ''
  return formatadorSemSimbolo.format(reais)
}

// Converte string monetária pt-BR (ex.: "1.234,56", "R$ 100,00", "50.25") em número em reais.
// Retorna NaN quando não há valor numérico válido.
export function parseMoedaBRL(texto: string): number {
  const limpo = texto.replace(/[^\d.,-]/g, '').trim()
  if (!limpo) return NaN
  const normalizado = limpo.includes(',')
    ? limpo.replace(/\./g, '').replace(',', '.')
    : limpo
  const n = Number(normalizado)
  return Number.isFinite(n) ? n : NaN
}
