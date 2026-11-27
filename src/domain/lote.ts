import { normalizarTexto, apenasDigitos } from './text'
import { validarDocumento, validarEmail } from './validacoes'
import { mascararDocumento, mascararTelefone, parseMoedaBRL } from './mascaras'
import type { DadosCliente, DadosDivida } from '../db/repo'

// ---------- Categorias de erro ----------

export type CategoriaErroLote =
  | 'conexao'
  | 'formato_arquivo'
  | 'formato_cabecalho'
  | 'formato_conteudo'
  | 'saldo_insuficiente'

export const ROTULO_CATEGORIA_ERRO: Record<CategoriaErroLote, string> = {
  conexao: 'Erro de conexão',
  formato_arquivo: 'Erro de formato de arquivo',
  formato_cabecalho: 'Erro de formato de cabeçalho',
  formato_conteudo: 'Erro de formato de conteúdo',
  saldo_insuficiente: 'Saldo de créditos insuficiente',
}

export class ErroImportacaoLote extends Error {
  readonly categoria: CategoriaErroLote
  readonly detalhes: string[]

  constructor(categoria: CategoriaErroLote, mensagem: string, detalhes: string[] = []) {
    super(mensagem)
    this.name = 'ErroImportacaoLote'
    this.categoria = categoria
    this.detalhes = detalhes.length > 0 ? detalhes : [mensagem]
  }
}

// ---------- Definição das colunas do modelo ----------

export const COLUNAS_CLIENTE_OBRIGATORIAS = ['nome_completo', 'telefone'] as const
export const COLUNAS_CLIENTE_OPCIONAIS = ['documento', 'email', 'endereco'] as const
export const COLUNAS_CLIENTE = [
  ...COLUNAS_CLIENTE_OBRIGATORIAS,
  ...COLUNAS_CLIENTE_OPCIONAIS,
] as const

export const CAMPOS_DIVIDA_OBRIGATORIOS = [
  'valor_total',
  'numero_parcelas',
  'dia_vencimento',
  'primeira_data',
] as const
export const CAMPOS_DIVIDA = ['descricao', ...CAMPOS_DIVIDA_OBRIGATORIOS] as const

export type CampoDividaLote = (typeof CAMPOS_DIVIDA)[number]

const REGEX_COLUNA_DIVIDA =
  /^divida_([1-9]\d*)_(descricao|valor_total|numero_parcelas|dia_vencimento|primeira_data)$/

// Cabeçalho padrão gerado nos arquivos modelo (inclui cliente + 2 blocos de dívida).
export function gerarCabecalhoModelo(qtdDividasModelo = 2): string[] {
  const cols: string[] = [...COLUNAS_CLIENTE]
  for (let i = 1; i <= qtdDividasModelo; i++) {
    for (const campo of CAMPOS_DIVIDA) {
      cols.push(`divida_${i}_${campo}`)
    }
  }
  return cols
}

// Normaliza nomes de coluna aceitando acentos, espaços, hífens e maiúsculas.
// Ex.: "Nome Completo" -> "nome_completo"; "E-mail" -> "email";
// "Dívida 1 - Valor Total" -> "divida_1_valor_total".
export function normalizarNomeColuna(bruto: string): string {
  const norm = normalizarTexto(bruto)
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  if (norm === 'e_mail') return 'email'
  return norm
}

// ---------- Validação de cabeçalho ----------

export interface CabecalhoValidado {
  /** Mapa coluna normalizada -> índice da coluna na planilha. */
  mapaColunas: Map<string, number>
  /** Índices de dívida encontrados em ordem crescente (ex.: [1, 2, 3]). */
  indicesDividas: number[]
}

export function validarCabecalhoLote(cabecalhoBruto: unknown[]): CabecalhoValidado {
  const erros: string[] = []
  const mapaColunas = new Map<string, number>()
  const camposPorDivida = new Map<number, Set<CampoDividaLote>>()
  const colunasClienteSet = new Set<string>(COLUNAS_CLIENTE)

  if (!Array.isArray(cabecalhoBruto) || cabecalhoBruto.length === 0) {
    throw new ErroImportacaoLote(
      'formato_cabecalho',
      'A primeira linha da planilha (cabeçalho) está vazia.',
    )
  }

  let colunasPreenchidas = 0
  cabecalhoBruto.forEach((celula, idx) => {
    const texto = String(celula ?? '').trim()
    if (!texto) return
    colunasPreenchidas++

    const chave = normalizarNomeColuna(texto)
    if (mapaColunas.has(chave)) {
      erros.push(`Coluna duplicada no cabeçalho: "${texto}" (${chave}).`)
      return
    }

    if (colunasClienteSet.has(chave)) {
      mapaColunas.set(chave, idx)
      return
    }

    const matchDivida = REGEX_COLUNA_DIVIDA.exec(chave)
    if (matchDivida) {
      const numeroDivida = parseInt(matchDivida[1], 10)
      const campo = matchDivida[2] as CampoDividaLote
      mapaColunas.set(chave, idx)
      const conjunto = camposPorDivida.get(numeroDivida) ?? new Set<CampoDividaLote>()
      conjunto.add(campo)
      camposPorDivida.set(numeroDivida, conjunto)
      return
    }

    erros.push(
      `Coluna desconhecida ou fora do padrão: "${texto}". Use os campos do modelo (ex.: nome_completo, telefone, divida_1_valor_total).`,
    )
  })

  if (colunasPreenchidas === 0) {
    throw new ErroImportacaoLote(
      'formato_cabecalho',
      'Nenhuma coluna de cabeçalho encontrada na primeira linha da planilha.',
    )
  }

  for (const obrigatoria of COLUNAS_CLIENTE_OBRIGATORIAS) {
    if (!mapaColunas.has(obrigatoria)) {
      erros.push(`Coluna obrigatória ausente no cabeçalho: "${obrigatoria}".`)
    }
  }

  const indicesDividas = Array.from(camposPorDivida.keys()).sort((a, b) => a - b)
  for (const k of indicesDividas) {
    const presentes = camposPorDivida.get(k)!
    const faltando = CAMPOS_DIVIDA_OBRIGATORIOS.filter((c) => !presentes.has(c))
    if (faltando.length > 0) {
      const nomes = faltando.map((c) => `divida_${k}_${c}`).join(', ')
      erros.push(`Grupo de dívida ${k} incompleto no cabeçalho. Faltam as colunas: ${nomes}.`)
    }
  }

  if (erros.length > 0) {
    throw new ErroImportacaoLote(
      'formato_cabecalho',
      'O cabeçalho da planilha não está no formato esperado.',
      erros,
    )
  }

  return { mapaColunas, indicesDividas }
}

// ---------- Conversores e validação de conteúdo ----------

function textoCelula(valor: unknown): string {
  if (valor === null || valor === undefined) return ''
  if (valor instanceof Date) return valor.toISOString()
  return String(valor).trim()
}

function criarDataISOSegura(ano: number, mes: number, dia: number): string | null {
  if (!Number.isInteger(ano) || !Number.isInteger(mes) || !Number.isInteger(dia)) return null
  if (ano < 1900 || ano > 2100 || mes < 1 || mes > 12 || dia < 1 || dia > 31) return null
  const d = new Date(Date.UTC(ano, mes - 1, dia))
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) {
    return null
  }
  const mm = String(mes).padStart(2, '0')
  const dd = String(dia).padStart(2, '0')
  return `${ano}-${mm}-${dd}`
}

// Aceita: Date, serial numérico do Excel (ex.: 46350), "DD/MM/AAAA" ou "AAAA-MM-DD".
export function normalizarDataPlanilha(valor: unknown): string | null {
  if (valor === null || valor === undefined || valor === '') return null

  if (valor instanceof Date && !Number.isNaN(valor.getTime())) {
    return criarDataISOSegura(valor.getUTCFullYear(), valor.getUTCMonth() + 1, valor.getUTCDate())
  }

  if (typeof valor === 'number' && Number.isFinite(valor) && valor > 0) {
    // Época Excel (1899-12-30 UTC) + dias inteiros.
    const dias = Math.floor(valor)
    const ms = Date.UTC(1899, 11, 30) + dias * 86_400_000
    const d = new Date(ms)
    return criarDataISOSegura(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
  }

  const texto = String(valor).trim()
  if (!texto) return null

  const matchISO = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(texto)
  if (matchISO) {
    return criarDataISOSegura(
      parseInt(matchISO[1], 10),
      parseInt(matchISO[2], 10),
      parseInt(matchISO[3], 10),
    )
  }

  const matchBR = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(texto)
  if (matchBR) {
    return criarDataISOSegura(
      parseInt(matchBR[3], 10),
      parseInt(matchBR[2], 10),
      parseInt(matchBR[1], 10),
    )
  }

  return null
}

export function normalizarValorPlanilha(valor: unknown): number {
  if (typeof valor === 'number') {
    return Number.isFinite(valor) ? Math.round(valor * 100) / 100 : NaN
  }
  const texto = textoCelula(valor)
  if (!texto) return NaN
  const num = parseMoedaBRL(texto)
  return Number.isFinite(num) ? Math.round(num * 100) / 100 : NaN
}

export function normalizarInteiroPlanilha(valor: unknown): number {
  if (typeof valor === 'number') {
    return Number.isInteger(valor) ? valor : NaN
  }
  const texto = textoCelula(valor)
  if (!/^-?\d+$/.test(texto)) return NaN
  return parseInt(texto, 10)
}

export interface RegistroLoteValido {
  /** Número real da linha na planilha (linha 2 = primeiro registro). */
  linha: number
  cliente: DadosCliente
  dividas: DadosDivida[]
}

export interface ErroLinhaLote {
  linha: number
  identificacao: string
  categoria: CategoriaErroLote
  motivos: string[]
}

export interface ResultadoAnaliseLote {
  totalLinhasComDados: number
  validos: RegistroLoteValido[]
  invalidos: ErroLinhaLote[]
}

// Analisa todas as linhas (incluindo o cabeçalho na linha 0) de uma matriz
// extraída de planilha, retornando os registros válidos e os erros por linha.
export function analisarMatrizLote(linhas: unknown[][]): ResultadoAnaliseLote {
  if (!Array.isArray(linhas) || linhas.length === 0) {
    throw new ErroImportacaoLote(
      'formato_arquivo',
      'A planilha está vazia e não contém cabeçalho nem dados.',
    )
  }

  const { mapaColunas, indicesDividas } = validarCabecalhoLote(linhas[0])

  const validos: RegistroLoteValido[] = []
  const invalidos: ErroLinhaLote[] = []

  const ler = (row: unknown[], chave: string): unknown => {
    const idx = mapaColunas.get(chave)
    return idx === undefined ? undefined : row[idx]
  }

  for (let i = 1; i < linhas.length; i++) {
    const row = Array.isArray(linhas[i]) ? linhas[i] : []
    const linhaPlanilha = i + 1

    // Ignora linhas totalmente em branco.
    const temAlgumValor = Array.from(mapaColunas.values()).some(
      (idx) => textoCelula(row[idx]) !== '',
    )
    if (!temAlgumValor) continue

    const motivos: string[] = []

    const nomeCompleto = textoCelula(ler(row, 'nome_completo'))
    const telefoneBruto = textoCelula(ler(row, 'telefone'))
    const documentoBruto = textoCelula(ler(row, 'documento'))
    const emailBruto = textoCelula(ler(row, 'email')).toLowerCase()
    const endereco = textoCelula(ler(row, 'endereco'))

    if (!nomeCompleto) {
      motivos.push('Nome completo obrigatório não informado.')
    }

    const digitosTel = apenasDigitos(telefoneBruto)
    if (!telefoneBruto) {
      motivos.push('Telefone obrigatório não informado.')
    } else if (digitosTel.length < 10 || digitosTel.length > 11) {
      motivos.push('Telefone inválido (informe DDD + 8 ou 9 dígitos).')
    }

    if (documentoBruto && !validarDocumento(documentoBruto)) {
      motivos.push('Documento inválido (verifique o CPF ou CNPJ).')
    }

    if (emailBruto && !validarEmail(emailBruto)) {
      motivos.push('E-mail em formato inválido.')
    }

    // Analisa todas as dívidas configuradas nas colunas divida_k_*.
    const dividas: DadosDivida[] = []
    for (const k of indicesDividas) {
      const descRaw = ler(row, `divida_${k}_descricao`)
      const valorRaw = ler(row, `divida_${k}_valor_total`)
      const parcelasRaw = ler(row, `divida_${k}_numero_parcelas`)
      const diaRaw = ler(row, `divida_${k}_dia_vencimento`)
      const dataRaw = ler(row, `divida_${k}_primeira_data`)

      const algumPreenchido = [descRaw, valorRaw, parcelasRaw, diaRaw, dataRaw].some(
        (v) => textoCelula(v) !== '',
      )
      if (!algumPreenchido) continue

      const prefixo = `Dívida ${k}`
      const valorTotal = normalizarValorPlanilha(valorRaw)
      const numeroParcelas = normalizarInteiroPlanilha(parcelasRaw)
      const diaVencimento = normalizarInteiroPlanilha(diaRaw)
      const primeiraData = normalizarDataPlanilha(dataRaw)
      const descricao = textoCelula(descRaw)

      let dividaValida = true
      if (!Number.isFinite(valorTotal) || valorTotal <= 0) {
        motivos.push(`${prefixo}: valor total inválido (deve ser maior que zero).`)
        dividaValida = false
      }
      if (!Number.isInteger(numeroParcelas) || numeroParcelas < 1) {
        motivos.push(`${prefixo}: número de parcelas inválido (inteiro a partir de 1).`)
        dividaValida = false
      }
      if (!Number.isInteger(diaVencimento) || diaVencimento < 1 || diaVencimento > 31) {
        motivos.push(`${prefixo}: dia de vencimento inválido (inteiro entre 1 e 31).`)
        dividaValida = false
      }
      if (!primeiraData) {
        motivos.push(`${prefixo}: primeira data inválida (use DD/MM/AAAA ou AAAA-MM-DD).`)
        dividaValida = false
      }

      if (dividaValida && primeiraData) {
        dividas.push({
          descricao: descricao || undefined,
          valorTotal,
          numeroParcelas,
          diaVencimento,
          primeiraData,
        })
      }
    }

    if (motivos.length > 0) {
      invalidos.push({
        linha: linhaPlanilha,
        identificacao: nomeCompleto || telefoneBruto || `Linha ${linhaPlanilha}`,
        categoria: 'formato_conteudo',
        motivos,
      })
    } else {
      validos.push({
        linha: linhaPlanilha,
        cliente: {
          nomeCompleto,
          telefone: mascararTelefone(digitosTel),
          documento: documentoBruto ? mascararDocumento(documentoBruto) : undefined,
          email: emailBruto || undefined,
          endereco: endereco || undefined,
        },
        dividas,
      })
    }
  }

  const totalLinhasComDados = validos.length + invalidos.length
  if (totalLinhasComDados === 0) {
    throw new ErroImportacaoLote(
      'formato_arquivo',
      'A planilha possui cabeçalho válido, mas nenhuma linha preenchida para importar.',
    )
  }

  return { totalLinhasComDados, validos, invalidos }
}

// ---------- Exportação de relatório de erros ----------

function escaparCsv(texto: string): string {
  return `"${texto.replace(/"/g, '""')}"`
}

export function gerarCsvErrosLote(erros: ErroLinhaLote[]): string {
  const cabecalho = ['Linha', 'Cliente', 'Categoria', 'Motivos'].join(';')
  const linhas = erros.map((e) =>
    [
      String(e.linha),
      escaparCsv(e.identificacao),
      escaparCsv(ROTULO_CATEGORIA_ERRO[e.categoria]),
      escaparCsv(e.motivos.join(' | ')),
    ].join(';'),
  )
  return [cabecalho, ...linhas].join('\n')
}
