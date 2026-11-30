import { parseMoedaBRL } from './mascaras'

export type ModoFormularioDivida = 'criacao' | 'edicao'

export interface EntradaValidacaoDivida {
  valorTexto: string
  numeroParcelasTexto: string
  diaVencimentoTexto: string
  primeiraData: string
  modo: ModoFormularioDivida
  /** Quando true, representa mensalidade recorrente (campo de parcelas desabilitado). */
  recorrente?: boolean
}

export interface ErrosDivida {
  valor?: string
  numeroParcelas?: string
  diaVencimento?: string
  primeiraData?: string
}

export interface DadosDividaValidados {
  valor: number
  numeroParcelas: number
  diaVencimento: number
  primeiraData: string
  recorrente: boolean
}

export interface ResultadoValidacaoDivida {
  valido: boolean
  erros: ErrosDivida
  dados?: DadosDividaValidados
}

const REGEX_INTEIRO_NAO_NEGATIVO = /^\d+$/
const REGEX_DATA_ISO = /^\d{4}-\d{2}-\d{2}$/

function ehDataISOValida(data: string): boolean {
  if (!REGEX_DATA_ISO.test(data)) return false
  const [ano, mes, dia] = data.split('-').map(Number)
  const d = new Date(Date.UTC(ano, mes - 1, dia))
  return (
    d.getUTCFullYear() === ano &&
    d.getUTCMonth() === mes - 1 &&
    d.getUTCDate() === dia
  )
}

// Valida os campos numéricos e de data de uma dívida, retornando mensagens
// explícitas por campo para exibição na UI.
// - Se `recorrente` for true: ignora o campo de número de parcelas (desabilitado),
//   exige valor da mensalidade > 0, dia de vencimento (1..31) e data válida.
// - No modo "criacao" (não recorrente): exige ao menos 1 parcela e valor > 0.
// - No modo "edicao" (não recorrente): permite 0 parcelas (quita restante).
export function validarCamposDivida(entrada: EntradaValidacaoDivida): ResultadoValidacaoDivida {
  const erros: ErrosDivida = {}
  const recorrente = Boolean(entrada.recorrente)

  let nParc = 1
  if (!recorrente) {
    const nParcTexto = entrada.numeroParcelasTexto.trim()
    const nParcInteiro = REGEX_INTEIRO_NAO_NEGATIVO.test(nParcTexto)
    nParc = nParcInteiro ? parseInt(nParcTexto, 10) : NaN

    if (!nParcInteiro || (entrada.modo === 'criacao' ? nParc < 1 : nParc < 0)) {
      erros.numeroParcelas =
        entrada.modo === 'criacao'
          ? 'Informe um número de parcelas inteiro a partir de 1.'
          : 'Informe um número de parcelas inteiro (0 ou maior).'
    }
  }

  const valorTrim = entrada.valorTexto.trim()
  const valorNum =
    !recorrente && valorTrim === '' && entrada.modo === 'edicao' && nParc === 0
      ? 0
      : parseMoedaBRL(valorTrim)

  if (recorrente) {
    if (!Number.isFinite(valorNum) || valorNum <= 0) {
      erros.valor = 'Informe o valor da mensalidade maior que zero.'
    }
  } else if (entrada.modo === 'criacao') {
    if (!Number.isFinite(valorNum) || valorNum <= 0) {
      erros.valor = 'Informe um valor total maior que zero.'
    }
  } else {
    const precisaValorPositivo = Number.isNaN(nParc) || nParc >= 1
    if (!Number.isFinite(valorNum) || valorNum < 0 || (precisaValorPositivo && valorNum <= 0)) {
      erros.valor = precisaValorPositivo
        ? 'Informe o valor em aberto maior que zero.'
        : 'Informe um valor válido (0 ou maior).'
    }
  }

  const diaTexto = entrada.diaVencimentoTexto.trim()
  const diaInteiro = REGEX_INTEIRO_NAO_NEGATIVO.test(diaTexto)
  const diaVenc = diaInteiro ? parseInt(diaTexto, 10) : NaN

  if (!diaInteiro || diaVenc < 1 || diaVenc > 31) {
    erros.diaVencimento = 'Informe um dia de vencimento entre 1 e 31.'
  }

  if (!ehDataISOValida(entrada.primeiraData.trim())) {
    erros.primeiraData = 'Informe uma data válida.'
  }

  if (Object.keys(erros).length > 0) {
    return { valido: false, erros }
  }

  return {
    valido: true,
    erros: {},
    dados: {
      valor: !recorrente && nParc === 0 ? 0 : valorNum,
      numeroParcelas: recorrente ? 1 : nParc,
      diaVencimento: diaVenc,
      primeiraData: entrada.primeiraData.trim(),
      recorrente,
    },
  }
}
