import { describe, it, expect } from 'vitest'
import {
  gerarModeloPlanilha,
  lerBufferPlanilha,
  parsearTextoCsv,
} from '../src/domain/planilha'
import { ErroImportacaoLote, gerarCabecalhoModelo } from '../src/domain/lote'

describe('planilha — geração de modelos e leitura de arquivos', () => {
  it('gera e lê modelos válidos em CSV, XLSX e ODS contendo o cabeçalho completo', async () => {
    const cabecalhoEsperado = gerarCabecalhoModelo(2)

    for (const formato of ['csv', 'xlsx', 'ods'] as const) {
      const { blob, nomeArquivo } = await gerarModeloPlanilha(formato)
      expect(nomeArquivo).toBe(`modelo_cadastro_clientes.${formato}`)
      const buffer = await blob.arrayBuffer()
      const matriz = await lerBufferPlanilha(buffer, nomeArquivo)

      expect(matriz.length).toBeGreaterThanOrEqual(1)
      expect(matriz[0]).toEqual(cabecalhoEsperado)
    }
  })

  it('parseia CSV com separador ";" ou ",", BOM UTF-8 e aspas escapadas', () => {
    const csvBR = '\ufeffnome_completo;telefone;endereco\r\n"Maria ""A""";11999990000;"Rua X, 10"\r\n'
    const resBR = parsearTextoCsv(csvBR)
    expect(resBR).toEqual([
      ['nome_completo', 'telefone', 'endereco'],
      ['Maria "A"', '11999990000', 'Rua X, 10'],
    ])

    const csvUS = 'nome_completo,telefone\nJoão,1133334444'
    expect(parsearTextoCsv(csvUS)).toEqual([
      ['nome_completo', 'telefone'],
      ['João', '1133334444'],
    ])
  })

  it('lança formato_arquivo para extensão não suportada, arquivo vazio ou arquivo corrompido', async () => {
    const textoQualquer = new TextEncoder().encode('conteudo').buffer

    await expect(lerBufferPlanilha(textoQualquer, 'clientes.pdf')).rejects.toMatchObject({
      name: 'ErroImportacaoLote',
      categoria: 'formato_arquivo',
    })

    await expect(lerBufferPlanilha(new ArrayBuffer(0), 'vazio.csv')).rejects.toMatchObject({
      name: 'ErroImportacaoLote',
      categoria: 'formato_arquivo',
    })

    // Texto simples renomeado para .xlsx (sem assinatura ZIP PK)
    await expect(lerBufferPlanilha(textoQualquer, 'falso.xlsx')).rejects.toMatchObject({
      name: 'ErroImportacaoLote',
      categoria: 'formato_arquivo',
    })

    // CSV com aspas sem fechamento
    expect(() => parsearTextoCsv('nome_completo;telefone\n"Sem fim;11999990000')).toThrow(
      ErroImportacaoLote,
    )
  })
})
