import { ErroImportacaoLote, gerarCabecalhoModelo } from './lote'

export type FormatoModeloPlanilha = 'xlsx' | 'csv' | 'ods'

export const EXTENSOES_ACEITAS = ['.xlsx', '.xls', '.ods', '.csv'] as const

const MIME_POR_FORMATO: Record<FormatoModeloPlanilha, string> = {
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  csv: 'text/csv;charset=utf-8;',
}

// Extrai a extensão em minúsculas de um nome de arquivo (ex.: "base.XLSX" -> ".xlsx").
export function obterExtensao(nomeArquivo: string): string {
  const idx = nomeArquivo.lastIndexOf('.')
  if (idx < 0) return ''
  return nomeArquivo.slice(idx).toLowerCase()
}

// Faz o parsing de texto CSV suportando separador ";" (padrão Excel BR) ou ",",
// BOM UTF-8, campos entre aspas e aspas escapadas ("").
export function parsearTextoCsv(conteudoBruto: string): string[][] {
  const texto = conteudoBruto.replace(/^\uFEFF/, '')
  if (!texto.trim()) return []

  // Detecta o separador pela primeira linha não vazia.
  const primeiraLinha = texto.split(/\r?\n/).find((l) => l.trim().length > 0) ?? ''
  const qtdPontoVirgula = (primeiraLinha.match(/;/g) ?? []).length
  const qtdVirgula = (primeiraLinha.match(/,/g) ?? []).length
  const separador = qtdPontoVirgula >= qtdVirgula ? ';' : ','

  const linhas: string[][] = []
  let linhaAtual: string[] = []
  let campoAtual = ''
  let dentroAspas = false

  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i]

    if (dentroAspas) {
      if (ch === '"') {
        if (texto[i + 1] === '"') {
          campoAtual += '"'
          i++
        } else {
          dentroAspas = false
        }
      } else {
        campoAtual += ch
      }
      continue
    }

    if (ch === '"') {
      dentroAspas = true
    } else if (ch === separador) {
      linhaAtual.push(campoAtual)
      campoAtual = ''
    } else if (ch === '\r') {
      if (texto[i + 1] === '\n') i++
      linhaAtual.push(campoAtual)
      linhas.push(linhaAtual)
      linhaAtual = []
      campoAtual = ''
    } else if (ch === '\n') {
      linhaAtual.push(campoAtual)
      linhas.push(linhaAtual)
      linhaAtual = []
      campoAtual = ''
    } else {
      campoAtual += ch
    }
  }

  if (dentroAspas) {
    throw new ErroImportacaoLote(
      'formato_arquivo',
      'Arquivo CSV malformado: há aspas abertas sem fechamento.',
    )
  }

  if (campoAtual.length > 0 || linhaAtual.length > 0) {
    linhaAtual.push(campoAtual)
    linhas.push(linhaAtual)
  }

  return linhas
}

// Valida assinatura binária básica para evitar aceitar arquivos de outro tipo
// apenas renomeados para .xlsx/.ods/.xls (ex.: PDF ou TXT renomeado).
function validarAssinaturaBinaria(bytes: Uint8Array, ext: string): void {
  if (bytes.length < 4) {
    throw new ErroImportacaoLote(
      'formato_arquivo',
      'O arquivo está corrompido ou incompleto para o formato selecionado.',
    )
  }
  const ehZip = bytes[0] === 0x50 && bytes[1] === 0x4b // PK (XLSX / ODS)
  const ehOle = bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0 // XLS

  if ((ext === '.xlsx' || ext === '.ods') && !ehZip) {
    throw new ErroImportacaoLote(
      'formato_arquivo',
      `O arquivo não corresponde a um documento ${ext.toUpperCase()} válido (pode estar corrompido ou renomeado de outro formato).`,
    )
  }
  if (ext === '.xls' && !ehOle && !ehZip) {
    throw new ErroImportacaoLote(
      'formato_arquivo',
      'O arquivo não corresponde a uma planilha Excel (.xls) válida.',
    )
  }
}

// Lê um ArrayBuffer de planilha (.csv, .xlsx, .xls, .ods) e devolve a matriz de células.
export async function lerBufferPlanilha(
  buffer: ArrayBuffer,
  nomeArquivo: string,
): Promise<unknown[][]> {
  const ext = obterExtensao(nomeArquivo)
  if (!EXTENSOES_ACEITAS.includes(ext as (typeof EXTENSOES_ACEITAS)[number])) {
    throw new ErroImportacaoLote(
      'formato_arquivo',
      `Formato de arquivo não suportado (${ext || 'sem extensão'}). Envie uma planilha .xlsx, .xls, .ods ou .csv.`,
    )
  }

  if (buffer.byteLength === 0) {
    throw new ErroImportacaoLote('formato_arquivo', 'O arquivo enviado está vazio (0 bytes).')
  }

  if (ext === '.csv') {
    // Rejeita arquivo binário renomeado para .csv (presença de bytes nulos).
    const bytes = new Uint8Array(buffer)
    for (let i = 0; i < Math.min(bytes.length, 1024); i++) {
      if (bytes[i] === 0) {
        throw new ErroImportacaoLote(
          'formato_arquivo',
          'O arquivo .csv parece conter dados binários inválidos. Salve-o como CSV UTF-8.',
        )
      }
    }
    const texto = new TextDecoder('utf-8').decode(bytes)
    const matriz = parsearTextoCsv(texto)
    if (matriz.length === 0) {
      throw new ErroImportacaoLote('formato_arquivo', 'O arquivo CSV não contém nenhum dado.')
    }
    return matriz
  }

  const bytes = new Uint8Array(buffer)
  validarAssinaturaBinaria(bytes, ext)

  try {
    const XLSX = await import('xlsx')
    const workbook = XLSX.read(bytes, { type: 'array', cellDates: true })
    const nomePrimeiraAba = workbook.SheetNames[0]
    if (!nomePrimeiraAba) {
      throw new ErroImportacaoLote('formato_arquivo', 'A planilha não possui nenhuma aba legível.')
    }
    const aba = workbook.Sheets[nomePrimeiraAba]
    const matriz = XLSX.utils.sheet_to_json<unknown[]>(aba, {
      header: 1,
      raw: true,
      defval: '',
      blankrows: false,
    })
    if (matriz.length === 0) {
      throw new ErroImportacaoLote('formato_arquivo', 'A primeira aba da planilha está vazia.')
    }
    return matriz
  } catch (e) {
    if (e instanceof ErroImportacaoLote) throw e
    throw new ErroImportacaoLote(
      'formato_arquivo',
      'Não foi possível ler a planilha. Verifique se o arquivo não está corrompido ou protegido por senha.',
    )
  }
}

export async function lerArquivoPlanilha(arquivo: File): Promise<unknown[][]> {
  const buffer = await arquivo.arrayBuffer()
  return lerBufferPlanilha(buffer, arquivo.name)
}

// ---------- Geração de modelos para download ----------

const LINHAS_INSTRUCOES: string[][] = [
  ['Campo', 'Obrigatorio', 'Formato / Observacao'],
  ['nome_completo', 'Sim', 'Nome completo do cliente (ex.: Maria Silva)'],
  ['telefone', 'Sim', 'Telefone com DDD (10 ou 11 digitos, ex.: (11) 99000-0000)'],
  ['documento', 'Nao', 'CPF (11 digitos) ou CNPJ (14 digitos) valido'],
  ['email', 'Nao', 'E-mail valido (ex.: maria@exemplo.com)'],
  ['endereco', 'Nao', 'Rua, numero, bairro e cidade'],
  ['divida_N_descricao', 'Nao', 'Descricao da divida N (ex.: Compra loja)'],
  ['divida_N_valor_total', 'Sim (se houver divida N)', 'Valor positivo (ex.: 150,00 ou 150.00)'],
  ['divida_N_numero_parcelas', 'Sim (se houver divida N)', 'Numero inteiro >= 1 (ex.: 3)'],
  ['divida_N_dia_vencimento', 'Sim (se houver divida N)', 'Dia do mes entre 1 e 31 (ex.: 10)'],
  ['divida_N_primeira_data', 'Sim (se houver divida N)', 'Data do 1o vencimento: DD/MM/AAAA ou AAAA-MM-DD'],
  ['', '', ''],
  [
    'Varias dividas',
    'Opcional',
    'Para criar 3 ou mais dividas na mesma linha, adicione colunas seguindo o mesmo padrao: divida_3_descricao, divida_3_valor_total, divida_3_numero_parcelas, divida_3_dia_vencimento, divida_3_primeira_data...',
  ],
]

export async function gerarModeloPlanilha(
  formato: FormatoModeloPlanilha,
): Promise<{ blob: Blob; nomeArquivo: string }> {
  const cabecalho = gerarCabecalhoModelo(2)
  const nomeArquivo = `modelo_cadastro_clientes.${formato}`

  if (formato === 'csv') {
    // BOM UTF-8 + separador ";" para abrir corretamente no Excel em português.
    const conteudo = '\ufeff' + cabecalho.join(';') + '\n'
    return {
      blob: new Blob([conteudo], { type: MIME_POR_FORMATO.csv }),
      nomeArquivo,
    }
  }

  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()

  const abaClientes = XLSX.utils.aoa_to_sheet([cabecalho])
  abaClientes['!cols'] = cabecalho.map((col) => ({ wch: Math.max(col.length + 4, 18) }))
  XLSX.utils.book_append_sheet(wb, abaClientes, 'Clientes')

  const abaInstrucoes = XLSX.utils.aoa_to_sheet(LINHAS_INSTRUCOES)
  abaInstrucoes['!cols'] = [{ wch: 28 }, { wch: 24 }, { wch: 70 }]
  XLSX.utils.book_append_sheet(wb, abaInstrucoes, 'Instrucoes')

  const saida = XLSX.write(wb, { bookType: formato, type: 'array' }) as ArrayBuffer
  return {
    blob: new Blob([saida], { type: MIME_POR_FORMATO[formato] }),
    nomeArquivo,
  }
}

export function dispararDownloadBlob(blob: Blob, nomeArquivo: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nomeArquivo
  a.click()
  URL.revokeObjectURL(url)
}
