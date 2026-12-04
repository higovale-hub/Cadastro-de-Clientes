import { describe, it, expect } from 'vitest'
import {
  gerarBlobCsvRelatorio,
  gerarBlobXlsxRelatorio,
  gerarConteudoCsvRelatorio,
} from '../src/domain/exportacaoRelatorios'

describe('exportacaoRelatorios — CSV (UTF-8 BOM ";") e XLSX (lazy chunk)', () => {
  it('gera CSV com BOM UTF-8, separador ponto e vírgula, escape de aspas e decimais com vírgula', () => {
    const csv = gerarConteudoCsvRelatorio({
      nomeBase: 'teste_relatorio',
      nomeAba: 'Teste',
      metadados: [['Relatorio', 'Inadimplencia']],
      cabecalhos: ['Cliente', 'Observacao', 'Valor (R$)'],
      linhas: [['Maria; "VIP"', 'Parcela 1', 125.5]],
    })

    expect(csv.startsWith('\ufeff')).toBe(true)
    const linhas = csv.replace(/^\ufeff/, '').split('\n')
    expect(linhas[0]).toBe('Relatorio;Inadimplencia')
    expect(linhas[1]).toBe('')
    expect(linhas[2]).toBe('Cliente;Observacao;Valor (R$)')
    expect(linhas[3]).toBe('"Maria; ""VIP""";Parcela 1;125,50')
  })

  it('gera Blob CSV e XLSX válidos e legíveis pelo pacote xlsx', async () => {
    const dados = {
      nomeBase: 'caixa_maio',
      nomeAba: 'Caixa / Maio [2026]',
      cabecalhos: ['Cliente', 'Valor'],
      linhas: [
        ['João', 150.25],
        ['Ana', 200],
      ],
    }

    const csvBlob = gerarBlobCsvRelatorio(dados)
    expect(csvBlob.nomeArquivo).toBe('caixa_maio.csv')
    expect(csvBlob.blob.size).toBeGreaterThan(0)

    const xlsxRes = await gerarBlobXlsxRelatorio(dados)
    expect(xlsxRes.nomeArquivo).toBe('caixa_maio.xlsx')
    expect(xlsxRes.blob.size).toBeGreaterThan(0)

    const XLSX = await import('xlsx')
    const wb = XLSX.read(await xlsxRes.blob.arrayBuffer(), { type: 'array' })
    expect(wb.SheetNames).toHaveLength(1)
    const aba = wb.Sheets[wb.SheetNames[0]]
    const matriz = XLSX.utils.sheet_to_json<unknown[]>(aba, { header: 1 })
    expect(matriz[0]).toEqual(['Cliente', 'Valor'])
    expect(matriz[1]).toEqual(['João', 150.25])
    expect(matriz[2]).toEqual(['Ana', 200])
  })
})
