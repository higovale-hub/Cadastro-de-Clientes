import { describe, it, expect } from 'vitest'
import {
  analisarMatrizLote,
  ErroImportacaoLote,
  gerarCabecalhoModelo,
  gerarCsvErrosLote,
  normalizarDataPlanilha,
  normalizarNomeColuna,
  validarCabecalhoLote,
} from '../src/domain/lote'

describe('lote — cabeçalho e normalização', () => {
  it('normaliza nomes de colunas com acentos, espaços e hífens', () => {
    expect(normalizarNomeColuna('Nome Completo')).toBe('nome_completo')
    expect(normalizarNomeColuna('Endereço')).toBe('endereco')
    expect(normalizarNomeColuna('E-mail')).toBe('email')
    expect(normalizarNomeColuna('Dívida 1 - Valor Total')).toBe('divida_1_valor_total')
    expect(normalizarNomeColuna('  divida_3_primeira_data  ')).toBe('divida_3_primeira_data')
  })

  it('aceita modelo padrão e múltiplas dívidas (divida_1_*, divida_2_*, divida_3_*)', () => {
    const cab = gerarCabecalhoModelo(3)
    const res = validarCabecalhoLote(cab)
    expect(res.indicesDividas).toEqual([1, 2, 3])
    expect(res.mapaColunas.has('nome_completo')).toBe(true)
    expect(res.mapaColunas.has('divida_3_primeira_data')).toBe(true)
  })

  it('rejeita cabeçalho sem colunas obrigatórias, com duplicadas, desconhecidas ou grupo de dívida incompleto', () => {
    try {
      validarCabecalhoLote(['nome_completo', 'coluna_estranha', 'divida_1_valor_total'])
      expect.fail('Deveria lançar erro de cabeçalho')
    } catch (e) {
      expect(e).toBeInstanceOf(ErroImportacaoLote)
      const err = e as ErroImportacaoLote
      expect(err.categoria).toBe('formato_cabecalho')
      expect(err.detalhes.some((d) => /telefone/i.test(d))).toBe(true)
      expect(err.detalhes.some((d) => /desconhecida/i.test(d))).toBe(true)
      expect(err.detalhes.some((d) => /Grupo de dívida 1 incompleto/i.test(d))).toBe(true)
    }

    expect(() => validarCabecalhoLote(['nome_completo', 'Nome Completo', 'telefone'])).toThrow(
      ErroImportacaoLote,
    )
  })
})

describe('lote — datas e análise de conteúdo', () => {
  it('converte datas em DD/MM/AAAA, AAAA-MM-DD, Date e serial Excel, rejeitando datas inválidas', () => {
    expect(normalizarDataPlanilha('15/12/2026')).toBe('2026-12-15')
    expect(normalizarDataPlanilha('2026-12-15')).toBe('2026-12-15')
    expect(normalizarDataPlanilha(new Date(Date.UTC(2026, 11, 15)))).toBe('2026-12-15')
    // Serial Excel 46371 -> 2026-12-15
    expect(normalizarDataPlanilha(46371)).toBe('2026-12-15')
    expect(normalizarDataPlanilha('31/02/2026')).toBeNull()
    expect(normalizarDataPlanilha('texto')).toBeNull()
  })

  it('analisa linhas válidas com 0, 1 ou múltiplas dívidas e separa linhas com erro de conteúdo', () => {
    const cab = gerarCabecalhoModelo(2)
    const matriz: unknown[][] = [
      cab,
      // Linha 2: válida com 2 dívidas
      [
        'Maria Silva',
        '11988887777',
        '52998224725',
        'maria@exemplo.com',
        'Rua A, 10',
        'Compra 1',
        '150,00',
        '3',
        '10',
        '10/12/2026',
        'Compra 2',
        200.5,
        2,
        15,
        '2026-12-15',
      ],
      // Linha 3: totalmente vazia (deve ser ignorada)
      ['', '', '', '', '', '', '', '', '', '', '', '', '', '', ''],
      // Linha 4: válida sem dívidas
      ['João Souza', '(11) 3333-4444', '', '', '', '', '', '', '', '', '', '', '', '', ''],
      // Linha 5: inválida (CPF inválido + dívida com dia 35 e valor 0)
      [
        'Pedro Erro',
        '11999990000',
        '111.111.111-11',
        'email-invalido',
        '',
        'Dívida ruim',
        '0,00',
        '0',
        '35',
        '99/99/2026',
        '',
        '',
        '',
        '',
        '',
      ],
    ]

    const res = analisarMatrizLote(matriz)
    expect(res.totalLinhasComDados).toBe(3)
    expect(res.validos).toHaveLength(2)
    expect(res.invalidos).toHaveLength(1)

    // Linha 2
    expect(res.validos[0].linha).toBe(2)
    expect(res.validos[0].cliente.telefone).toBe('(11) 98888-7777')
    expect(res.validos[0].cliente.documento).toBe('529.982.247-25')
    expect(res.validos[0].dividas).toHaveLength(2)
    expect(res.validos[0].dividas[0]).toEqual({
      descricao: 'Compra 1',
      valorTotal: 150,
      numeroParcelas: 3,
      diaVencimento: 10,
      primeiraData: '2026-12-10',
    })
    expect(res.validos[0].dividas[1]).toEqual({
      descricao: 'Compra 2',
      valorTotal: 200.5,
      numeroParcelas: 2,
      diaVencimento: 15,
      primeiraData: '2026-12-15',
    })

    // Linha 4 (sem dívidas)
    expect(res.validos[1].linha).toBe(4)
    expect(res.validos[1].dividas).toHaveLength(0)

    // Linha 5 (inválida)
    expect(res.invalidos[0].linha).toBe(5)
    expect(res.invalidos[0].categoria).toBe('formato_conteudo')
    expect(res.invalidos[0].motivos.length).toBeGreaterThanOrEqual(5)
  })

  it('lança erro formato_arquivo quando planilha tem apenas cabeçalho sem linhas preenchidas', () => {
    const cab = gerarCabecalhoModelo(1)
    try {
      analisarMatrizLote([cab, ['', '', '', '', '']])
      expect.fail('Deveria lançar erro')
    } catch (e) {
      expect(e).toBeInstanceOf(ErroImportacaoLote)
      expect((e as ErroImportacaoLote).categoria).toBe('formato_arquivo')
    }
  })

  it('gera CSV de erros com cabeçalho e escape correto', () => {
    const csv = gerarCsvErrosLote([
      {
        linha: 5,
        identificacao: 'Maria "Teste"',
        categoria: 'formato_conteudo',
        motivos: ['Telefone inválido', 'E-mail inválido'],
      },
    ])
    expect(csv).toContain('Linha;Cliente;Categoria;Motivos')
    expect(csv).toContain('5;"Maria ""Teste""";"Erro de formato de conteúdo";"Telefone inválido | E-mail inválido"')
  })
})
