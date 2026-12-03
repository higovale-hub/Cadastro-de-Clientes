import { getDataClient } from '../client'
import { normalizarEmail } from '../constants'
import type {
  CloudAdapter,
  ClienteRemoto,
  DividaRemota,
  ParcelaRemota,
  PagamentoRemoto,
  UsuarioAutorizadoRemoto,
  EmpresaRemota,
  RecargaRemota,
  ConsumoCreditoRemoto,
} from './types'

// Adapter de produção: fala com o Amplify Data (AppSync + DynamoDB) na nuvem.

interface RespostaGraphQL<T> {
  data: T
  errors?: Array<{ message?: string; errorType?: string }> | null
}

function temErros(errors: RespostaGraphQL<unknown>['errors']): boolean {
  return Array.isArray(errors) && errors.length > 0
}

function extrairMensagemErro(
  errors: RespostaGraphQL<unknown>['errors'],
  fallback: string,
): string {
  if (!Array.isArray(errors) || errors.length === 0) return fallback
  const mensagens = errors
    .map((e) => e?.message?.trim())
    .filter((m): m is string => Boolean(m))
  return mensagens.length > 0 ? `${fallback}: ${mensagens.join('; ')}` : fallback
}

// Em entidades imutáveis (Pagamento, Recarga, ConsumoCredito), um retry após
// queda de rede pode receber erro de item já existente pelo mesmo UUID.
// Nesses casos a operação é idempotente e não deve travar a fila de sync.
function ehErroItemJaExiste(errors: RespostaGraphQL<unknown>['errors']): boolean {
  if (!Array.isArray(errors) || errors.length === 0) return false
  return errors.every((e) => {
    const tipo = (e?.errorType ?? '').toLowerCase()
    const msg = (e?.message ?? '').toLowerCase()
    return (
      tipo.includes('conditionalcheckfailed') ||
      msg.includes('conditionalcheckfailed') ||
      msg.includes('conditional request failed')
    )
  })
}

async function listarTudo<T>(
  listar: (args: { nextToken?: string | null }) => Promise<{
    data: T[]
    nextToken?: string | null
    errors?: Array<{ message?: string; errorType?: string }> | null
  }>,
  contexto: string,
): Promise<T[]> {
  const itens: T[] = []
  let nextToken: string | null | undefined = undefined
  do {
    const res = await listar({ nextToken })
    if (temErros(res.errors)) {
      throw new Error(extrairMensagemErro(res.errors, contexto))
    }
    itens.push(...res.data)
    nextToken = res.nextToken
  } while (nextToken)
  return itens
}

async function upsertComValidacao(
  atualizar: () => Promise<RespostaGraphQL<unknown>>,
  criar: () => Promise<RespostaGraphQL<unknown>>,
  contexto: string,
): Promise<void> {
  const upd = await atualizar()
  if (!temErros(upd.errors)) return

  const crt = await criar()
  if (temErros(crt.errors)) {
    throw new Error(extrairMensagemErro(crt.errors, contexto))
  }
}

async function criarImutavelComValidacao(
  criar: () => Promise<RespostaGraphQL<unknown>>,
  contexto: string,
): Promise<void> {
  const res = await criar()
  if (temErros(res.errors) && !ehErroItemJaExiste(res.errors)) {
    throw new Error(extrairMensagemErro(res.errors, contexto))
  }
}

export class AmplifyAdapter implements CloudAdapter {
  readonly nome = 'amplify'

  async listarClientes(empresaId?: string): Promise<ClienteRemoto[]> {
    const client = getDataClient()
    const filter = empresaId ? { empresaId: { eq: empresaId } } : undefined
    const itens = await listarTudo(
      (a) => client.models.Cliente.list({ ...a, filter }),
      'Falha ao listar clientes',
    )
    return itens.map((c) => ({
      id: c.id,
      empresaId: c.empresaId,
      nomeCompleto: c.nomeCompleto,
      nomeBusca: c.nomeBusca,
      telefone: c.telefone,
      documento: c.documento,
      documentoBusca: c.documentoBusca,
      email: c.email,
      endereco: c.endereco,
      criadoEm: c.criadoEm,
      atualizadoEm: c.atualizadoEm,
    }))
  }

  async listarDividas(empresaId?: string): Promise<DividaRemota[]> {
    const client = getDataClient()
    const filter = empresaId ? { empresaId: { eq: empresaId } } : undefined
    const itens = await listarTudo(
      (a) => client.models.Divida.list({ ...a, filter }),
      'Falha ao listar dívidas',
    )
    return itens.map((d) => ({
      id: d.id,
      empresaId: d.empresaId,
      clienteId: d.clienteId,
      descricao: d.descricao,
      valorTotal: d.valorTotal,
      numeroParcelas: d.numeroParcelas,
      diaVencimento: d.diaVencimento,
      primeiraData: d.primeiraData,
      recorrente: d.recorrente ?? null,
      status: (d.status ?? 'ativa') as 'ativa' | 'quitada',
      criadoEm: d.criadoEm,
      atualizadoEm: d.atualizadoEm,
    }))
  }

  async listarParcelas(empresaId?: string): Promise<ParcelaRemota[]> {
    const client = getDataClient()
    const filter = empresaId ? { empresaId: { eq: empresaId } } : undefined
    const itens = await listarTudo(
      (a) => client.models.Parcela.list({ ...a, filter }),
      'Falha ao listar parcelas',
    )
    return itens.map((p) => ({
      id: p.id,
      empresaId: p.empresaId,
      dividaId: p.dividaId,
      clienteId: p.clienteId,
      numero: p.numero,
      valor: p.valor,
      vencimento: p.vencimento,
      status: (p.status ?? 'aberta') as 'aberta' | 'paga',
      pagoEm: p.pagoEm,
      ultimoLembreteEm: p.ultimoLembreteEm ?? null,
      atualizadoEm: p.atualizadoEm,
    }))
  }

  async listarPagamentos(empresaId?: string): Promise<PagamentoRemoto[]> {
    const client = getDataClient()
    const filter = empresaId ? { empresaId: { eq: empresaId } } : undefined
    const itens = await listarTudo(
      (a) => client.models.Pagamento.list({ ...a, filter }),
      'Falha ao listar pagamentos',
    )
    return itens.map((pg) => ({
      id: pg.id,
      empresaId: pg.empresaId,
      parcelaId: pg.parcelaId,
      dividaId: pg.dividaId,
      clienteId: pg.clienteId,
      valorPago: pg.valorPago,
      dataPagamento: pg.dataPagamento,
    }))
  }

  async salvarCliente(item: ClienteRemoto): Promise<void> {
    const client = getDataClient()
    await upsertComValidacao(
      () => client.models.Cliente.update(item),
      () => client.models.Cliente.create(item),
      'Falha ao salvar cliente',
    )
  }

  async salvarDivida(item: DividaRemota): Promise<void> {
    const client = getDataClient()
    await upsertComValidacao(
      () => client.models.Divida.update(item),
      () => client.models.Divida.create(item),
      'Falha ao salvar dívida',
    )
  }

  async salvarParcela(item: ParcelaRemota): Promise<void> {
    const client = getDataClient()
    await upsertComValidacao(
      () => client.models.Parcela.update(item),
      () => client.models.Parcela.create(item),
      'Falha ao salvar parcela',
    )
  }

  async deletarParcela(id: string): Promise<void> {
    const client = getDataClient()
    const res = await client.models.Parcela.delete({ id })
    // Se a parcela já não existe na nuvem, a deleção é idempotente.
    if (temErros(res.errors) && !ehErroItemJaExiste(res.errors)) {
      throw new Error(extrairMensagemErro(res.errors, 'Falha ao remover parcela'))
    }
  }

  async criarPagamento(item: PagamentoRemoto): Promise<void> {
    const client = getDataClient()
    await criarImutavelComValidacao(
      () => client.models.Pagamento.create(item),
      'Falha ao registrar pagamento',
    )
  }

  // ---- Empresas / créditos ----
  async obterEmpresa(id: string): Promise<EmpresaRemota | null> {
    const client = getDataClient()
    const res = await client.models.Empresa.get({ id })
    if (temErros(res.errors)) {
      throw new Error(extrairMensagemErro(res.errors, 'Falha ao buscar empresa'))
    }
    const e = res.data
    if (!e) return null
    return {
      id: e.id,
      nome: e.nome,
      documento: e.documento,
      documentoBusca: e.documentoBusca,
      plano: e.plano ?? null,
      statusAssinatura: e.statusAssinatura ?? null,
      assinaturaValidaAte: e.assinaturaValidaAte ?? null,
      valorMensal: e.valorMensal ?? null,
      saldoCreditos: e.saldoCreditos,
      criadoEm: e.criadoEm,
      atualizadoEm: e.atualizadoEm,
    }
  }

  async listarEmpresas(): Promise<EmpresaRemota[]> {
    const client = getDataClient()
    const itens = await listarTudo(
      (a) => client.models.Empresa.list(a),
      'Falha ao listar empresas',
    )
    return itens.map((e) => ({
      id: e.id,
      nome: e.nome,
      documento: e.documento,
      documentoBusca: e.documentoBusca,
      plano: e.plano ?? null,
      statusAssinatura: e.statusAssinatura ?? null,
      assinaturaValidaAte: e.assinaturaValidaAte ?? null,
      valorMensal: e.valorMensal ?? null,
      saldoCreditos: e.saldoCreditos,
      criadoEm: e.criadoEm,
      atualizadoEm: e.atualizadoEm,
    }))
  }

  async salvarEmpresa(item: EmpresaRemota): Promise<void> {
    const client = getDataClient()
    await upsertComValidacao(
      () => client.models.Empresa.update(item),
      () => client.models.Empresa.create(item),
      'Falha ao salvar empresa',
    )
  }

  async removerEmpresa(id: string): Promise<void> {
    const client = getDataClient()
    const res = await client.models.Empresa.delete({ id })
    if (temErros(res.errors)) {
      throw new Error(extrairMensagemErro(res.errors, 'Falha ao remover empresa'))
    }
  }

  async listarRecargas(empresaId?: string): Promise<RecargaRemota[]> {
    const client = getDataClient()
    const filter = empresaId ? { empresaId: { eq: empresaId } } : undefined
    const itens = await listarTudo(
      (a) => client.models.Recarga.list({ ...a, filter }),
      'Falha ao listar recargas',
    )
    return itens.map((r) => ({
      id: r.id,
      empresaId: r.empresaId,
      creditos: r.creditos,
      valorReais: r.valorReais,
      origem: r.origem,
      criadoEm: r.criadoEm,
    }))
  }

  async criarRecarga(item: RecargaRemota): Promise<void> {
    const client = getDataClient()
    await criarImutavelComValidacao(
      () => client.models.Recarga.create(item),
      'Falha ao registrar recarga',
    )
  }

  async listarConsumos(empresaId?: string): Promise<ConsumoCreditoRemoto[]> {
    const client = getDataClient()
    const filter = empresaId ? { empresaId: { eq: empresaId } } : undefined
    const itens = await listarTudo(
      (a) => client.models.ConsumoCredito.list({ ...a, filter }),
      'Falha ao listar consumos',
    )
    return itens.map((c) => ({
      id: c.id,
      empresaId: c.empresaId,
      creditos: c.creditos,
      motivo: c.motivo,
      referenciaId: c.referenciaId,
      criadoEm: c.criadoEm,
    }))
  }

  async criarConsumo(item: ConsumoCreditoRemoto): Promise<void> {
    const client = getDataClient()
    await criarImutavelComValidacao(
      () => client.models.ConsumoCredito.create(item),
      'Falha ao registrar consumo de crédito',
    )
  }

  // ---- Usuários ----
  async listarUsuariosAutorizados(empresaId?: string): Promise<UsuarioAutorizadoRemoto[]> {
    const client = getDataClient()
    const filter = empresaId ? { empresaId: { eq: empresaId } } : undefined
    const itens = await listarTudo(
      (a) => client.models.UsuarioAutorizado.list({ ...a, filter }),
      'Falha ao listar usuários autorizados',
    )
    return itens.map((u) => ({
      id: u.id,
      empresaId: u.empresaId,
      email: u.email,
      nome: u.nome,
      papel: (u.papel ?? 'operador') as 'admin_empresa' | 'operador',
      criadoEm: u.criadoEm,
      criadoPor: u.criadoPor,
    }))
  }

  async buscarUsuarioPorEmail(email: string): Promise<UsuarioAutorizadoRemoto | null> {
    const client = getDataClient()
    const emailNorm = normalizarEmail(email)
    // Percorre todas as páginas até encontrar (evita perder resultados em scans paginados).
    let nextToken: string | null | undefined = undefined
    do {
      const res: Awaited<ReturnType<typeof client.models.UsuarioAutorizado.list>> =
        await client.models.UsuarioAutorizado.list({
          filter: { email: { eq: emailNorm } },
          nextToken,
        })
      if (temErros(res.errors)) {
        throw new Error(extrairMensagemErro(res.errors, 'Falha ao buscar usuário por e-mail'))
      }
      if (res.data.length > 0) {
        const u = res.data[0]
        return {
          id: u.id,
          empresaId: u.empresaId,
          email: u.email,
          nome: u.nome,
          papel: (u.papel ?? 'operador') as 'admin_empresa' | 'operador',
          criadoEm: u.criadoEm,
          criadoPor: u.criadoPor,
        }
      }
      nextToken = res.nextToken
    } while (nextToken)
    return null
  }

  async criarUsuarioAutorizado(item: UsuarioAutorizadoRemoto): Promise<void> {
    const client = getDataClient()
    const res = await client.models.UsuarioAutorizado.create(item)
    if (temErros(res.errors)) {
      throw new Error(extrairMensagemErro(res.errors, 'Falha ao criar usuário'))
    }
  }

  async removerUsuarioAutorizado(id: string): Promise<void> {
    const client = getDataClient()
    const res = await client.models.UsuarioAutorizado.delete({ id })
    if (temErros(res.errors)) {
      throw new Error(extrairMensagemErro(res.errors, 'Falha ao remover usuário'))
    }
  }

  // ---- Custom Mutations Seguras (AWS Lambda — SEC-01, SEC-02, SEC-03) ----
  async autoCadastrarEmpresa(params: {
    nomeEmpresa: string
    documento?: string | null
    nomeAdmin?: string | null
  }): Promise<{ empresaId: string; plano: string; saldoCreditos: number }> {
    const client = getDataClient()
    const res = await client.mutations.autoCadastrarEmpresa({
      nomeEmpresa: params.nomeEmpresa,
      documento: params.documento ?? undefined,
      nomeAdmin: params.nomeAdmin ?? undefined,
    })
    if (temErros(res.errors) || !res.data) {
      throw new Error(extrairMensagemErro(res.errors, 'Falha ao criar conta da empresa'))
    }
    return {
      empresaId: res.data.empresaId,
      plano: res.data.plano,
      saldoCreditos: res.data.saldoCreditos,
    }
  }

  async consumirCreditosSeguro(params: {
    consumoId: string
    creditos: number
    motivo: string
    referenciaId?: string | null
    empresaId?: string | null
  }): Promise<{ ok: boolean; consumoId: string; novoSaldo: number }> {
    const client = getDataClient()
    const res = await client.mutations.consumirCreditosEmpresa({
      consumoId: params.consumoId,
      creditos: params.creditos,
      motivo: params.motivo,
      referenciaId: params.referenciaId ?? undefined,
      empresaId: params.empresaId ?? undefined,
    })
    if (temErros(res.errors) || !res.data) {
      throw new Error(extrairMensagemErro(res.errors, 'Falha ao debitar créditos'))
    }
    return {
      ok: res.data.ok,
      consumoId: res.data.consumoId,
      novoSaldo: res.data.novoSaldo,
    }
  }

  async autorizarUsuarioSeguro(params: {
    email: string
    nome?: string | null
    papel: 'admin_empresa' | 'operador'
    empresaId?: string | null
  }): Promise<{ id: string; empresaId: string; email: string; papel: string }> {
    const client = getDataClient()
    const res = await client.mutations.autorizarUsuarioEmpresa({
      email: params.email,
      nome: params.nome ?? undefined,
      papel: params.papel,
      empresaId: params.empresaId ?? undefined,
    })
    if (temErros(res.errors) || !res.data) {
      throw new Error(extrairMensagemErro(res.errors, 'Falha ao autorizar usuário'))
    }
    return {
      id: res.data.id,
      empresaId: res.data.empresaId,
      email: res.data.email,
      papel: res.data.papel,
    }
  }

  async removerUsuarioSeguro(usuarioId: string): Promise<{ ok: boolean; id: string }> {
    const client = getDataClient()
    const res = await client.mutations.removerUsuarioEmpresa({ usuarioId })
    if (temErros(res.errors) || !res.data) {
      throw new Error(extrairMensagemErro(res.errors, 'Falha ao remover usuário'))
    }
    return { ok: res.data.ok, id: res.data.id }
  }

  async enviarLembreteWhatsappSeguro(params: {
    parcelaId: string
    empresaId?: string | null
  }): Promise<{
    modo: 'api' | 'assistido'
    enviadoEm: string
    novoSaldo: number
    mensagem: string
    linkWhatsapp: string | null
  }> {
    const client = getDataClient()
    const res = await client.mutations.enviarLembreteWhatsapp({
      parcelaId: params.parcelaId,
      empresaId: params.empresaId ?? undefined,
    })
    if (temErros(res.errors) || !res.data) {
      throw new Error(extrairMensagemErro(res.errors, 'Falha ao enviar lembrete WhatsApp'))
    }
    return {
      modo: res.data.modo === 'api' ? 'api' : 'assistido',
      enviadoEm: res.data.enviadoEm,
      novoSaldo: res.data.novoSaldo,
      mensagem: res.data.mensagem,
      linkWhatsapp: res.data.linkWhatsapp ?? null,
    }
  }
}
