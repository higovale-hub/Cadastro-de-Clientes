import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  ScanCommand,
  TransactWriteCommand,
  type ScanCommandOutput,
} from '@aws-sdk/lib-dynamodb'

declare const process: { env: Record<string, string | undefined> }

function gerarId(): string {
  return crypto.randomUUID()
}

// ---------- Tipos ----------

export interface IdentidadeCognito {
  sub?: string
  username?: string
  groups?: string[] | null
  claims?: Record<string, unknown> | null
}

export interface EventoAppSync {
  info: { fieldName: string }
  arguments: Record<string, unknown>
  identity?: IdentidadeCognito | null
}

export interface EnvSegurancaTenant {
  EMPRESA_TABLE_NAME: string
  USUARIO_TABLE_NAME: string
  CONSUMO_TABLE_NAME: string
}

interface RegistroEmpresa {
  id: string
  nome: string
  plano?: 'gratis' | 'essencial' | 'profissional' | null
  statusAssinatura?: 'ativa' | 'carencia' | 'suspensa' | null
  assinaturaValidaAte?: string | null
  saldoCreditos: number
}

interface RegistroUsuario {
  id: string
  empresaId: string
  email: string
  nome?: string | null
  papel: 'admin_empresa' | 'operador'
}

const LIMITE_USUARIOS_POR_PLANO: Record<'gratis' | 'essencial' | 'profissional', number> = {
  gratis: 1,
  essencial: 3,
  profissional: 10,
}

const MOTIVOS_CONSUMO_PERMITIDOS = new Set([
  'lembrete_whatsapp',
  'edicao_divida',
  'consulta_documento',
])
const REGEX_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function criarDocClient(): DynamoDBDocumentClient {
  return DynamoDBDocumentClient.from(new DynamoDBClient({}), {
    marshallOptions: { removeUndefinedValues: true },
  })
}

function normalizarEmail(email: string): string {
  return email.trim().toLowerCase()
}

function apenasDigitos(valor: string): string {
  return valor.replace(/\D/g, '')
}

function extrairIdentidade(identity?: IdentidadeCognito | null): {
  email: string
  ehSuperAdmin: boolean
} {
  const claims = identity?.claims ?? {}
  const emailBruto =
    typeof claims.email === 'string'
      ? claims.email
      : typeof identity?.username === 'string' && identity.username.includes('@')
        ? identity.username
        : ''
  const email = normalizarEmail(emailBruto)
  if (!email || !REGEX_EMAIL.test(email)) {
    throw new Error('Sessão Cognito inválida: e-mail verificado não encontrado no JWT.')
  }
  const grupos = Array.isArray(identity?.groups)
    ? identity!.groups
    : Array.isArray(claims['cognito:groups'])
      ? (claims['cognito:groups'] as string[])
      : []
  return {
    email,
    ehSuperAdmin: grupos.includes('admin'),
  }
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

async function contarUsuariosEmpresa(
  doc: DynamoDBDocumentClient,
  tableName: string,
  empresaId: string,
): Promise<number> {
  let total = 0
  let ExclusiveStartKey: Record<string, unknown> | undefined = undefined
  do {
    const res: ScanCommandOutput = await doc.send(
      new ScanCommand({
        TableName: tableName,
        FilterExpression: 'empresaId = :emp',
        ExpressionAttributeValues: { ':emp': empresaId },
        Select: 'COUNT',
        ExclusiveStartKey,
      }),
    )
    total += res.Count ?? 0
    ExclusiveStartKey = res.LastEvaluatedKey
  } while (ExclusiveStartKey)
  return total
}

function avaliarAssinaturaSuspensa(emp: RegistroEmpresa): boolean {
  if (emp.statusAssinatura === 'suspensa') return true
  const plano = emp.plano ?? 'essencial'
  if (plano === 'gratis') return false
  if (emp.assinaturaValidaAte && /^\d{4}-\d{2}-\d{2}$/.test(emp.assinaturaValidaAte)) {
    const hoje = new Date()
    const hojeUTC = Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), hoje.getUTCDate())
    const [y, m, d] = emp.assinaturaValidaAte.split('-').map(Number)
    const valUTC = Date.UTC(y, m - 1, d)
    const diasAtraso = Math.floor((hojeUTC - valUTC) / (1000 * 60 * 60 * 24))
    return diasAtraso > 5
  }
  return false
}

// ---------- Lógica principal (exportada para testes unitários) ----------

export async function executarOperacaoSeguraTenant(
  event: EventoAppSync,
  doc: DynamoDBDocumentClient,
  env: EnvSegurancaTenant,
): Promise<unknown> {
  const { email, ehSuperAdmin } = extrairIdentidade(event.identity)
  const field = event.info.fieldName
  const args = event.arguments ?? {}

  // 1. SEC-01 + SEC-02: Auto-cadastro travado server-side no plano Grátis com 0 créditos.
  if (field === 'autoCadastrarEmpresa') {
    const nomeEmpresa = String(args.nomeEmpresa ?? '').trim()
    if (!nomeEmpresa || nomeEmpresa.length > 160) {
      throw new Error('Informe um nome de empresa válido.')
    }
    const documentoBruto = typeof args.documento === 'string' ? args.documento.trim() : ''
    const documento = documentoBruto || null
    const documentoBusca = documento ? apenasDigitos(documento) : null
    const nomeAdminBruto = typeof args.nomeAdmin === 'string' ? args.nomeAdmin.trim() : ''
    const nomeAdmin = nomeAdminBruto || null

    const jaExiste = await buscarUsuarioPorEmail(doc, env.USUARIO_TABLE_NAME, email)
    if (jaExiste) {
      throw new Error('Este e-mail já está vinculado a uma empresa.')
    }

    const agora = new Date().toISOString()
    const empresaId = gerarId()
    const usuarioId = gerarId()

    await doc.send(
      new TransactWriteCommand({
        TransactItems: [
          {
            Put: {
              TableName: env.EMPRESA_TABLE_NAME,
              ConditionExpression: 'attribute_not_exists(id)',
              Item: {
                id: empresaId,
                nome: nomeEmpresa,
                documento,
                documentoBusca,
                plano: 'gratis',
                statusAssinatura: 'ativa',
                assinaturaValidaAte: null,
                valorMensal: 0,
                saldoCreditos: 0,
                criadoEm: agora,
                atualizadoEm: agora,
                createdAt: agora,
                updatedAt: agora,
                __typename: 'Empresa',
              },
            },
          },
          {
            Put: {
              TableName: env.USUARIO_TABLE_NAME,
              ConditionExpression: 'attribute_not_exists(id)',
              Item: {
                id: usuarioId,
                empresaId,
                email,
                nome: nomeAdmin,
                papel: 'admin_empresa',
                criadoEm: agora,
                criadoPor: 'auto_cadastro',
                createdAt: agora,
                updatedAt: agora,
                __typename: 'UsuarioAutorizado',
              },
            },
          },
        ],
      }),
    )

    return { empresaId, plano: 'gratis', saldoCreditos: 0 }
  }

  // 2. SEC-01 + SEC-03: Débito condicional atômico de créditos extras derivado do JWT.
  if (field === 'consumirCreditosEmpresa') {
    const consumoId = String(args.consumoId ?? '').trim()
    const creditos = Number(args.creditos)
    const motivo = String(args.motivo ?? '').trim()
    const referenciaId =
      typeof args.referenciaId === 'string' && args.referenciaId.trim()
        ? args.referenciaId.trim()
        : null

    if (!consumoId || consumoId.length > 100) {
      throw new Error('Identificador de consumo inválido.')
    }
    if (!Number.isInteger(creditos) || creditos <= 0 || creditos > 100) {
      throw new Error('Quantidade de créditos inválida.')
    }
    if (!MOTIVOS_CONSUMO_PERMITIDOS.has(motivo)) {
      throw new Error('Motivo de consumo não permitido.')
    }

    const vinculo = await buscarUsuarioPorEmail(doc, env.USUARIO_TABLE_NAME, email)
    const empresaId =
      ehSuperAdmin && typeof args.empresaId === 'string' && args.empresaId.trim()
        ? args.empresaId.trim()
        : vinculo?.empresaId
    if (!empresaId) {
      throw new Error('Usuário não está vinculado a nenhuma empresa.')
    }

    const agora = new Date().toISOString()
    try {
      await doc.send(
        new TransactWriteCommand({
          TransactItems: [
            {
              Update: {
                TableName: env.EMPRESA_TABLE_NAME,
                Key: { id: empresaId },
                UpdateExpression:
                  'SET saldoCreditos = saldoCreditos - :qtd, atualizadoEm = :agora, updatedAt = :agora',
                ConditionExpression: 'attribute_exists(id) AND saldoCreditos >= :qtd',
                ExpressionAttributeValues: {
                  ':qtd': creditos,
                  ':agora': agora,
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
                  creditos,
                  motivo,
                  referenciaId,
                  criadoEm: agora,
                  createdAt: agora,
                  updatedAt: agora,
                  __typename: 'ConsumoCredito',
                },
              },
            },
          ],
        }),
      )
    } catch (erro: unknown) {
      const nomeErro = erro instanceof Error ? erro.name : ''
      if (nomeErro === 'TransactionCanceledException') {
        // Verifica idempotência: se o consumo já existia (retry de rede), retorna sucesso.
        const existente = await doc.send(
          new GetCommand({ TableName: env.CONSUMO_TABLE_NAME, Key: { id: consumoId } }),
        )
        if (existente.Item && existente.Item.empresaId === empresaId) {
          const empAtual = await doc.send(
            new GetCommand({ TableName: env.EMPRESA_TABLE_NAME, Key: { id: empresaId } }),
          )
          return {
            ok: true,
            consumoId,
            novoSaldo: Number(empAtual.Item?.saldoCreditos ?? 0),
          }
        }
        throw new Error('Saldo de créditos insuficiente para esta operação.')
      }
      throw erro
    }

    const empAtualizada = await doc.send(
      new GetCommand({ TableName: env.EMPRESA_TABLE_NAME, Key: { id: empresaId } }),
    )
    return {
      ok: true,
      consumoId,
      novoSaldo: Number(empAtualizada.Item?.saldoCreditos ?? 0),
    }
  }

  // 3. SEC-01: Autorizar usuário na própria empresa (validando papel admin_empresa e limite do plano).
  if (field === 'autorizarUsuarioEmpresa') {
    const novoEmail = normalizarEmail(String(args.email ?? ''))
    if (!REGEX_EMAIL.test(novoEmail)) {
      throw new Error('Informe um e-mail válido.')
    }
    const papel = args.papel === 'admin_empresa' ? 'admin_empresa' : 'operador'
    const nome = typeof args.nome === 'string' && args.nome.trim() ? args.nome.trim() : null

    const vinculo = await buscarUsuarioPorEmail(doc, env.USUARIO_TABLE_NAME, email)
    let empresaId: string | undefined
    if (ehSuperAdmin && typeof args.empresaId === 'string' && args.empresaId.trim()) {
      empresaId = args.empresaId.trim()
    } else if (vinculo && vinculo.papel === 'admin_empresa') {
      empresaId = vinculo.empresaId
    }
    if (!empresaId) {
      throw new Error('Apenas administradores da empresa podem autorizar novos usuários.')
    }

    const jaVinculado = await buscarUsuarioPorEmail(doc, env.USUARIO_TABLE_NAME, novoEmail)
    if (jaVinculado) {
      throw new Error('Este e-mail já está vinculado a uma empresa.')
    }

    const empRes = await doc.send(
      new GetCommand({ TableName: env.EMPRESA_TABLE_NAME, Key: { id: empresaId } }),
    )
    const empresa = empRes.Item as RegistroEmpresa | undefined
    if (!empresa) throw new Error('Empresa não encontrada.')

    if (avaliarAssinaturaSuspensa(empresa)) {
      throw new Error('Assinatura suspensa. Regularize o plano para autorizar novos usuários.')
    }

    const plano = empresa.plano ?? 'essencial'
    const limite = LIMITE_USUARIOS_POR_PLANO[plano] ?? 3
    const qtdAtual = await contarUsuariosEmpresa(doc, env.USUARIO_TABLE_NAME, empresaId)
    if (qtdAtual >= limite) {
      throw new Error(
        `Limite de ${limite} usuário(s) do plano atingido. Faça upgrade para adicionar mais pessoas.`,
      )
    }

    const agora = new Date().toISOString()
    const id = gerarId()
    await doc.send(
      new PutCommand({
        TableName: env.USUARIO_TABLE_NAME,
        ConditionExpression: 'attribute_not_exists(id)',
        Item: {
          id,
          empresaId,
          email: novoEmail,
          nome,
          papel,
          criadoEm: agora,
          criadoPor: email,
          createdAt: agora,
          updatedAt: agora,
          __typename: 'UsuarioAutorizado',
        },
      }),
    )

    return { id, empresaId, email: novoEmail, papel }
  }

  // 4. SEC-01: Remover usuário garantindo isolamento de tenant e bloqueando auto-remoção.
  if (field === 'removerUsuarioEmpresa') {
    const usuarioId = String(args.usuarioId ?? '').trim()
    if (!usuarioId) throw new Error('Usuário inválido.')

    const alvoRes = await doc.send(
      new GetCommand({ TableName: env.USUARIO_TABLE_NAME, Key: { id: usuarioId } }),
    )
    const alvo = alvoRes.Item as RegistroUsuario | undefined
    if (!alvo) throw new Error('Usuário não encontrado.')

    if (normalizarEmail(alvo.email) === email) {
      throw new Error('Você não pode remover o seu próprio acesso.')
    }

    if (!ehSuperAdmin) {
      const vinculo = await buscarUsuarioPorEmail(doc, env.USUARIO_TABLE_NAME, email)
      if (!vinculo || vinculo.papel !== 'admin_empresa' || vinculo.empresaId !== alvo.empresaId) {
        throw new Error('Sem permissão para remover este usuário.')
      }
    }

    await doc.send(
      new DeleteCommand({
        TableName: env.USUARIO_TABLE_NAME,
        Key: { id: usuarioId },
      }),
    )
    return { ok: true, id: usuarioId }
  }

  throw new Error(`Operação não suportada: ${field}`)
}

const docClient = criarDocClient()

export const handler = async (event: EventoAppSync) => {
  return executarOperacaoSeguraTenant(event, docClient, {
    EMPRESA_TABLE_NAME: process.env.EMPRESA_TABLE_NAME ?? '',
    USUARIO_TABLE_NAME: process.env.USUARIO_TABLE_NAME ?? '',
    CONSUMO_TABLE_NAME: process.env.CONSUMO_TABLE_NAME ?? '',
  })
}
