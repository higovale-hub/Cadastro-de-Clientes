// Utilitário de exportação de relatórios para .xlsx (reutilizando o lazy chunk de xlsx)
// e .csv (UTF-8 com BOM e separador ";" compatível com Excel em pt-BR).

import { dispararDownloadBlob } from './planilha'

export type FormatoExportacaoRelatorio = 'xlsx' | 'csv'

export interface DadosExportacaoRelatorio {
  /** Nome base sem extensão (ex.: "inadimplencia_2026-05-10") */
  nomeBase: string
  /** Nome da aba no arquivo .xlsx (máximo 31 caracteres no Excel) */
  nomeAba: string
  /** Linhas opcionais de cabeçalho/contexto antes da tabela */
  metadados?: string[][]
  /** Rótulos das colunas */
  cabecalhos: string[]
  /** Linhas de dados */
  linhas: Array<Array<string | number>>
}

const MIME_CSV = 'text/csv;charset=utf-8;'
const MIME_XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'

function formatarCelulaCsv(valor: string | number): string {
  if (typeof valor === 'number') {
    return Number.isInteger(valor) ? String(valor) : valor.toFixed(2).replace('.', ',')
  }
  const texto = String(valor ?? '')
  if (/[;"\r\n]/.test(texto)) {
    return `"${texto.replace(/"/g, '""')}"`
  }
  return texto
}

function sanitizarNomeAba(nome: string): string {
  const limpo = nome.replace(/[\\/?*[\]:]/g, ' ').trim()
  return (limpo || 'Relatorio').slice(0, 31)
}

/**
 * Gera conteúdo CSV com BOM UTF-8 e separador ";" (padrão Excel em português).
 */
export function gerarConteudoCsvRelatorio(dados: DadosExportacaoRelatorio): string {
  const linhasSaida: string[] = []

  if (dados.metadados && dados.metadados.length > 0) {
    for (const meta of dados.metadados) {
      linhasSaida.push(meta.map(formatarCelulaCsv).join(';'))
    }
    linhasSaida.push('')
  }

  linhasSaida.push(dados.cabecalhos.map(formatarCelulaCsv).join(';'))

  for (const linha of dados.linhas) {
    linhasSaida.push(linha.map(formatarCelulaCsv).join(';'))
  }

  return '\ufeff' + linhasSaida.join('\n')
}

/**
 * Gera Blob CSV pronto para download.
 */
export function gerarBlobCsvRelatorio(
  dados: DadosExportacaoRelatorio,
): { blob: Blob; nomeArquivo: string } {
  const conteudo = gerarConteudoCsvRelatorio(dados)
  return {
    blob: new Blob([conteudo], { type: MIME_CSV }),
    nomeArquivo: `${dados.nomeBase}.csv`,
  }
}

/**
 * Gera Blob XLSX sob demanda (lazy import de 'xlsx' para manter o bundle inicial enxuto).
 */
export async function gerarBlobXlsxRelatorio(
  dados: DadosExportacaoRelatorio,
): Promise<{ blob: Blob; nomeArquivo: string }> {
  const XLSX = await import('xlsx')
  const wb = XLSX.utils.book_new()

  const matriz: Array<Array<string | number>> = []
  if (dados.metadados && dados.metadados.length > 0) {
    for (const meta of dados.metadados) {
      matriz.push(meta)
    }
    matriz.push([])
  }
  matriz.push(dados.cabecalhos)
  for (const linha of dados.linhas) {
    matriz.push(linha)
  }

  const aba = XLSX.utils.aoa_to_sheet(matriz)
  // Calcula largura confortável para cada coluna com limite razoável.
  const qtdColunas = dados.cabecalhos.length
  const larguras: Array<{ wch: number }> = []
  for (let c = 0; c < qtdColunas; c++) {
    let maxLen = String(dados.cabecalhos[c] ?? '').length
    for (const linha of dados.linhas) {
      const len = String(linha[c] ?? '').length
      if (len > maxLen) maxLen = len
    }
    larguras.push({ wch: Math.min(Math.max(maxLen + 3, 12), 48) })
  }
  aba['!cols'] = larguras

  XLSX.utils.book_append_sheet(wb, aba, sanitizarNomeAba(dados.nomeAba))
  const saida = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer

  return {
    blob: new Blob([saida], { type: MIME_XLSX }),
    nomeArquivo: `${dados.nomeBase}.xlsx`,
  }
}

/**
 * Gera e dispara o download do relatório no formato escolhido (.xlsx ou .csv).
 */
export async function exportarRelatorio(
  formato: FormatoExportacaoRelatorio,
  dados: DadosExportacaoRelatorio,
): Promise<string> {
  const arquivo =
    formato === 'csv' ? gerarBlobCsvRelatorio(dados) : await gerarBlobXlsxRelatorio(dados)
  dispararDownloadBlob(arquivo.blob, arquivo.nomeArquivo)
  return arquivo.nomeArquivo
}
