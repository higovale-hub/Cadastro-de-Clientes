import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import {
  DynamoDBDocumentClient,
  GetCommand,
  ScanCommand,
  TransactWriteCommand,
  type ScanCommandOutput,
} from '@aws-sdk/lib-dynamodb'

declare const process: { env: Record<string, string | undefined> }

function gerarId(): string {
  return crypto.randomUUID()
}

export interface IdentidadeCognito {
  sub?: string
  username?: string
  groups?: string[] | null
  claims?: Record<string, unknown> | null
}

export interface EventoWhatsappAppSync {
  arguments: {
    parcelaId?: string
    empresaId?: string | null
  }
  identity?: IdentidadeCognito | null
}

export interface EnvEnviarWhatsapp {
  EMPRESA_TABLE_NAME: string
  USUARIO_TABLE_NAME: string
  CONSUMO_TABLE_NAME: string
  PARCELA_TABLE_NAME: string
  CLIENTE_TABLE_NAME: string
  DIVIDA_TABLE_NAME: string
  WHATSAPP_API_URL?: string
  WHATSAPP_ACCESS_TOKEN?: string
}

export interface ResultadoWhatsappLambda {
  modo: 'api' | 'assistido'
  enviadoEm: string
  novoSaldo: number
  mensagem: string
  linkWhatsapp: string | null
}

interface RegistroUsuario {
  id: string
  empresaId: string
  email: string
  papel: string
}

interface RegistroEmpresa {
  id: string
  nome: string
  saldoCreditos: number
}

interface RegistroCliente {
  id: string
  empresaId: string
  nomeCompleto: string
  telefone: string
}

interface RegistroDivida {
  id: string
  empresaId: string
  descricao?: string | null
  recorrente?: boolean | null
}

interface RegistroParcela {
  id: string
  empresaId: string
  dividaId: string
  clienteId: string
  numero: number
  valor: number
  vencimento: string
  status: 'aberta' | 'paga'
  ultimoLembreteEm?: string | null
}

const CUSTO_LEMBRETE = 1

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n)
}

function hojeISOBrasilia(agora: Date): string {
  // Converte para America/Sao_Paulo (UTC-3 fixo) para consistência com vencimentos BR.
  const br = new Date(agora.getTime() - 3 * 60 * 60 * 1000)
  return `${br.getUTCFullYear()}-${pad2(br.getUTCMonth() + 1)}-${pad2(br.getUTCDate())}`
}

function formatBR(iso: string): string {
  const [y, m, d] = iso.split('-')
  if (!y || !m || !d) return iso
  return `${d}/${m}/${y}`
}

function formatBRL(valor: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(valor)
}

function normalizarTelefoneWhatsappBR(telefone: string): string | null {
  const digitos = telefone.replace(/\D/g, '')
  if (digitos.length === 10 || digitos.length === 11) return `55${digitos}`
  if ((digitos.length === 12 || digitos.length === 13) && digitos.startsWith('55')) return digitos
  return null
}

function montarMensagem(params: {
  nomeCliente: string
  nomeEmpresa: string
  valor: number
  vencimentoISO: string
  numeroParcela: number
  descricaoDivida?: string | null
  recorrente?: boolean | null
  hojeISO: string
}): string {
  const valorFmt = formatBRL(params.valor)
  const dataFmt = formatBR(params.vencimentoISO)
  const ref = params.descricaoDivida
    ? ` (${params.descricaoDivida})`
    : params.recorrente
      ? ' (Mensalidade)'
      : ''
  const situacao =
    params.vencimentoISO < params.hojeISO
      ? `venceu em ${dataFmt}`
      : params.vencimentoISO === params.hojeISO
        ? `vence hoje (${dataFmt})`
        : `vence em ${dataFmt}`
  return `Olá, ${params.nomeCliente}! Lembrete de ${params.nomeEmpresa}: a parcela #${params.numeroParcela}${ref} no valor de ${valorFmt} ${situacao}. Caso já tenha efetuado o pagamento, por favor desconsidere.`
}

async function buscarUsuarioPorEmail(
  doc: DynamoDBDocumentClient,
  tableName: string,
  email: string,
): Promise<RegistroUsuario | null> {
  let ExclusiveStartKey: Record<string, unknown> | undefined = undefined
  do {
    const res: ScanCommandOutput = await doc.send(
      new ScanCommand({
        TableName: tableName,
        FilterExpression: 'email = :email',
        ExpressionAttributeValues: { ':email': email },
        ExclusiveStartKey,
      }),
    )
    if (res.Items && res.Items.length > 0) {
      return res.Items[0] as RegistroUsuario
    }
    ExclusiveStartKey = res.LastEvaluatedKey
  } while (ExclusiveStartKey)
  return null
}

export async function executarEnvioLembreteWhatsapp(
  event: EventoWhatsappAppSync,
  doc: DynamoDBDocumentClient,
  env: EnvEnviarWhatsapp,
  fetchFn: typeof fetch = fetch,
  agora: Date = new Date(),
): Promise<ResultadoWhatsappLambda> {
  // 1. Validação do JWT Cognito (extraído e assinado pelo AppSync).
  const claims = event.identity?.claims ?? {}
  const emailBruto =
    typeof claims.email === 'string'
      ? claims.email
      : typeof event.identity?.username === 'string' && event.identity.username.includes('@')
        ? event.identity.username
        : ''
  const email = emailBruto.trim().toLowerCase()
  if (!email) {
    throw new Error('Autenticação Cognito obrigatória para enviar lembretes.')
  }

  const grupos = Array.isArray(event.identity?.groups)
    ? event.identity!.groups
    : Array.isArray(claims['cognito:groups'])
      ? (claims['cognito:groups'] as string[])
      : []
  const ehSuperAdmin = grupos.includes('admin')

  const parcelaId = String(event.arguments?.parcelaId ?? '').trim()
  if (!parcelaId) throw new Error('Informe a parcela para envio do lembrete.')

  // 2. Derivação server-side do empresaId (isolamento multi-tenant).
  const vinculo = await buscarUsuarioPorEmail(doc, env.USUARIO_TABLE_NAME, email)
  const empresaId =
    ehSuperAdmin && event.arguments?.empresaId?.trim()
      ? event.arguments.empresaId.trim()
      : vinculo?.empresaId
  if (!empresaId) {
    throw new Error('Usuário não vinculado a nenhuma empresa autorizada.')
  }

  // 3. Leitura e validação de pertencimento ao tenant.
  const [parcelaRes, empresaRes] = await Promise.all([
    doc.send(new GetCommand({ TableName: env.PARCELA_TABLE_NAME, Key: { id: parcelaId } })),
    doc.send(new GetCommand({ TableName: env.EMPRESA_TABLE_NAME, Key: { id: empresaId } })),
  ])

  const parcela = parcelaRes.Item as RegistroParcela | undefined
  if (!parcela || parcela.empresaId !== empresaId) {
    throw new Error('Parcela não encontrada para esta empresa.')
  }
  if (parcela.status !== 'aberta') {
    throw new Error('Esta parcela já foi paga.')
  }

  const empresa = empresaRes.Item as RegistroEmpresa | undefined
  if (!empresa) {
    throw new Error('Empresa não encontrada.')
  }
  if (empresa.saldoCreditos < CUSTO_LEMBRETE) {
    throw new Error('Saldo de créditos extras insuficiente (necessário 1 crédito).')
  }

  const hojeISO = hojeISOBrasilia(agora)
  if (parcela.ultimoLembreteEm) {
    const dtUltimo = new Date(parcela.ultimoLembreteEm)
    if (!Number.isNaN(dtUltimo.getTime()) && hojeISOBrasilia(dtUltimo) === hojeISO) {
      throw new Error('Já foi enviado um lembrete para esta parcela hoje.')
    }
  }

  const [clienteRes, dividaRes] = await Promise.all([
    doc.send(new GetCommand({ TableName: env.CLIENTE_TABLE_NAME, Key: { id: parcela.clienteId } })),
    doc.send(new GetCommand({ TableName: env.DIVIDA_TABLE_NAME, Key: { id: parcela.dividaId } })),
  ])

  const cliente = clienteRes.Item as RegistroCliente | undefined
  if (!cliente || cliente.empresaId !== empresaId) {
    throw new Error('Cliente não encontrado para esta empresa.')
  }

  const telefoneE164 = normalizarTelefoneWhatsappBR(cliente.telefone)
  if (!telefoneE164) {
    throw new Error('Telefone do cliente inválido para WhatsApp.')
  }

  const divida = dividaRes.Item as RegistroDivida | undefined
  const mensagem = montarMensagem({
    nomeCliente: cliente.nomeCompleto,
    nomeEmpresa: empresa.nome,
    valor: parcela.valor,
    vencimentoISO: parcela.vencimento,
    numeroParcela: parcela.numero,
    descricaoDivida: divida?.descricao,
    recorrente: divida?.recorrente,
    hojeISO,
  })

  // 4. Disparo na Meta Cloud API (se configurada via env segura da Lambda) ANTES de debitar.
  const apiUrl = env.WHATSAPP_API_URL?.trim()
  const apiToken = env.WHATSAPP_ACCESS_TOKEN?.trim()
  let modo: 'api' | 'assistido' = 'assistido'
  let linkWhatsapp: string | null = `https://wa.me/${telefoneE164}?text=${encodeURIComponent(mensagem)}`

  if (apiUrl && apiToken) {
    if (!apiUrl.startsWith('https://')) {
      throw new Error('WHATSAPP_API_URL deve usar HTTPS.')
    }
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 12000)
    let resp: Response
    try {
      resp = await fetchFn(apiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiToken}`,
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: telefoneE164,
          type: 'text',
          text: { body: mensagem },
        }),
        signal: controller.signal,
      })
    } catch {
      throw new Error('Falha ao conectar à API do WhatsApp. Nenhum crédito foi debitado.')
    } finally {
      clearTimeout(timeout)
    }

    if (!resp.ok) {
      throw new Error('A API do WhatsApp rejeitou o envio. Nenhum crédito foi debitado.')
    }
    modo = 'api'
    linkWhatsapp = null
  }

  // 5. Débito condicional atômico (saldoCreditos >= 1) + registro de consumo + selo na parcela.
  const enviadoEm = agora.toISOString()
  const consumoId = gerarId()
  try {
    await doc.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Update: {
              TableName: env.EMPRESA_TABLE_NAME,
              Key: { id: empresaId },
              UpdateExpression:
                'SET saldoCreditos = saldoCreditos - :custo, atualizadoEm = :agora, updatedAt = :agora',
              ConditionExpression: 'attribute_exists(id) AND saldoCreditos >= :custo',
              ExpressionAttributeValues: {
                ':custo': CUSTO_LEMBRETE,
                ':agora': enviadoEm,
              },
            },
          },
          {
            Put: {
              TableName: env.CONSUMO_TABLE_NAME,
              ConditionExpression: 'attribute_not_exists(id)',
              Item: {
                id: consumoId,
                empresaId,
                creditos: CUSTO_LEMBRETE,
                motivo: 'lembrete_whatsapp',
                referenciaId: parcelaId,
                criadoEm: enviadoEm,
                createdAt: enviadoEm,
                updatedAt: enviadoEm,
                __typename: 'ConsumoCredito',
              },
            },
          },
          {
            Update: {
              TableName: env.PARCELA_TABLE_NAME,
              Key: { id: parcelaId },
              UpdateExpression:
                'SET ultimoLembreteEm = :agora, atualizadoEm = :agora, updatedAt = :agora',
              ConditionExpression: 'attribute_exists(id) AND empresaId = :emp AND #st = :aberta',
              ExpressionAttributeNames: { '#st': 'status' },
              ExpressionAttributeValues: {
                ':agora': enviadoEm,
                ':emp': empresaId,
                ':aberta': 'aberta',
              },
            },
          },
        ],
      }),
    )
  } catch (erro: unknown) {
    if (erro instanceof Error && erro.name === 'TransactionCanceledException') {
      throw new Error('Saldo insuficiente ou parcela já alterada. Recarregue e tente novamente.')
    }
    throw erro
  }

  return {
    modo,
    enviadoEm,
    novoSaldo: Math.max(0, empresa.saldoCreditos - CUSTO_LEMBRETE),
    mensagem,
    linkWhatsapp,
  }
}

const docClient = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
})

export const handler = async (event: EventoWhatsappAppSync) => {
  return executarEnvioLembreteWhatsapp(event, docClient, {
    EMPRESA_TABLE_NAME: process.env.EMPRESA_TABLE_NAME ?? '',
    USUARIO_TABLE_NAME: process.env.USUARIO_TABLE_NAME ?? '',
    CONSUMO_TABLE_NAME: process.env.CONSUMO_TABLE_NAME ?? '',
    PARCELA_TABLE_NAME: process.env.PARCELA_TABLE_NAME ?? '',
    CLIENTE_TABLE_NAME: process.env.CLIENTE_TABLE_NAME ?? '',
    DIVIDA_TABLE_NAME: process.env.DIVIDA_TABLE_NAME ?? '',
    WHATSAPP_API_URL: process.env.WHATSAPP_API_URL,
    WHATSAPP_ACCESS_TOKEN: process.env.WHATSAPP_ACCESS_TOKEN,
  })
}
