import {
  AssinaturaBloqueadaError,
  criarCliente,
  criarDivida,
  LimitePlanoError,
  obterEmpresaAtiva,
  SaldoInsuficienteError,
} from './repo'
import { nuvemAtiva } from '../aws/adapters'
import { obterStatus, sincronizar } from '../aws/sync'
import { podeUsarCadastroEmLote } from '../domain/planos'
import {
  analisarMatrizLote,
  ErroImportacaoLote,
  type ErroLinhaLote,
  type ResultadoAnaliseLote,
} from '../domain/lote'

export interface SucessoLinhaLote {
  linha: number
  clienteId: string
  nomeCompleto: string
  qtdDividas: number
}

export interface RelatorioImportacaoLote {
  totalLinhas: number
  totalSucessos: number
  totalDividasCriadas: number
  totalErros: number
  sucessos: SucessoLinhaLote[]
  erros: ErroLinhaLote[]
  /** Preenchido se ocorrer falha de conexão durante a sincronização com a nuvem após a importação. */
  erroConexao: string | null
}

// Verifica conectividade quando a integração com a nuvem está habilitada.
export function verificarConexaoParaLote(): void {
  if (nuvemAtiva() && typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new ErroImportacaoLote(
      'conexao',
      'Sem conexão com a internet. Verifique sua rede antes de enviar o cadastro em lote.',
    )
  }
}

// Persiste cada linha válida (cliente + suas dívidas), consolidando o relatório
// de sucessos e falhas (incluindo erros de conteúdo pré-validados e saldo insuficiente).
export async function executarImportacaoLote(
  entrada: unknown[][] | ResultadoAnaliseLote,
): Promise<RelatorioImportacaoLote> {
  verificarConexaoParaLote()

  // Valida se o plano/assinatura da empresa permite cadastro em lote.
  const empresa = await obterEmpresaAtiva().catch(() => undefined)
  if (empresa) {
    const permissao = podeUsarCadastroEmLote(empresa)
    if (!permissao.permitido) {
      throw new ErroImportacaoLote('formato_conteudo', permissao.motivo!)
    }
  }

  const analise: ResultadoAnaliseLote = Array.isArray(entrada)
    ? analisarMatrizLote(entrada)
    : entrada

  const sucessos: SucessoLinhaLote[] = []
  const erros: ErroLinhaLote[] = [...analise.invalidos]
  let totalDividasCriadas = 0

  for (const item of analise.validos) {
    try {
      const cliente = await criarCliente(item.cliente)
      let dividasCriadas = 0
      const errosDividas: string[] = []

      for (let i = 0; i < item.dividas.length; i++) {
        try {
          await criarDivida(cliente.id, item.dividas[i])
          dividasCriadas++
          totalDividasCriadas++
        } catch (e) {
          errosDividas.push(
            `Dívida ${i + 1}: ${e instanceof Error ? e.message : 'erro ao vincular dívida.'}`,
          )
        }
      }

      if (errosDividas.length > 0) {
        erros.push({
          linha: item.linha,
          identificacao: item.cliente.nomeCompleto,
          categoria: 'formato_conteudo',
          motivos: [
            `Cliente cadastrado, mas houve falha ao vincular dívida(s): ${errosDividas.join('; ')}`,
          ],
        })
      }

      sucessos.push({
        linha: item.linha,
        clienteId: cliente.id,
        nomeCompleto: cliente.nomeCompleto,
        qtdDividas: dividasCriadas,
      })
    } catch (e) {
      if (
        e instanceof SaldoInsuficienteError ||
        e instanceof LimitePlanoError ||
        e instanceof AssinaturaBloqueadaError
      ) {
        erros.push({
          linha: item.linha,
          identificacao: item.cliente.nomeCompleto,
          categoria: 'saldo_insuficiente',
          motivos: [e.message],
        })
      } else {
        erros.push({
          linha: item.linha,
          identificacao: item.cliente.nomeCompleto,
          categoria: 'formato_conteudo',
          motivos: [e instanceof Error ? e.message : 'Erro inesperado ao cadastrar cliente.'],
        })
      }
    }
  }

  erros.sort((a, b) => a.linha - b.linha)

  // Tenta sincronizar imediatamente com a nuvem quando ativa, avisando se houver erro de conexão.
  let erroConexao: string | null = null
  if (sucessos.length > 0 && nuvemAtiva()) {
    try {
      await sincronizar()
      const status = await obterStatus()
      if (status.ultimoErro) {
        erroConexao = `Os registros foram salvos no dispositivo, mas houve erro de conexão ao sincronizar com a nuvem: ${status.ultimoErro}`
      }
    } catch (e) {
      erroConexao = `Os registros foram salvos no dispositivo, mas houve erro de conexão ao sincronizar com a nuvem: ${e instanceof Error ? e.message : 'falha de rede.'}`
    }
  }

  return {
    totalLinhas: analise.totalLinhasComDados,
    totalSucessos: sucessos.length,
    totalDividasCriadas,
    totalErros: erros.length,
    sucessos,
    erros,
    erroConexao,
  }
}
