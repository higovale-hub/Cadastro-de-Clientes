// Cria as tabelas no DynamoDB Local (Docker). Idempotente: pula tabelas
// que já existem. Rode com o Docker no ar:  node scripts/criar-tabelas.mjs
import {
  DynamoDBClient,
  CreateTableCommand,
  ListTablesCommand,
} from '@aws-sdk/client-dynamodb'

// Evita que o SDK tente buscar credenciais no metadata do EC2/IMDS,
// o que causa travamentos longos fora da AWS (ex.: Windows local).
process.env.AWS_EC2_METADATA_DISABLED = 'true'

const ENDPOINT = process.env.DYNAMO_ENDPOINT ?? 'http://127.0.0.1:8001'

const client = new DynamoDBClient({
  endpoint: ENDPOINT,
  region: 'local',
  credentials: { accessKeyId: 'local', secretAccessKey: 'local' },
  maxAttempts: 3,
})

const gsiEmpresa = {
  IndexName: 'empresaId-index',
  KeySchema: [{ AttributeName: 'empresaId', KeyType: 'HASH' }],
  Projection: { ProjectionType: 'ALL' },
}

const gsiEmpresaPorData = {
  IndexName: 'empresaId-index',
  KeySchema: [
    { AttributeName: 'empresaId', KeyType: 'HASH' },
    { AttributeName: 'criadoEm', KeyType: 'RANGE' },
  ],
  Projection: { ProjectionType: 'ALL' },
}

// Todas as tabelas têm chave primária simples "id" (string).
// Entidades multi-tenant têm GSI "empresaId-index" para consultas sem Full Scan;
// UsuarioAutorizado tem também GSI "email-index" para o login restrito.
const tabelas = [
  {
    TableName: 'Cliente',
    extraAttrs: [{ AttributeName: 'empresaId', AttributeType: 'S' }],
    gsis: [gsiEmpresa],
  },
  {
    TableName: 'Divida',
    extraAttrs: [{ AttributeName: 'empresaId', AttributeType: 'S' }],
    gsis: [gsiEmpresa],
  },
  {
    TableName: 'Parcela',
    extraAttrs: [{ AttributeName: 'empresaId', AttributeType: 'S' }],
    gsis: [gsiEmpresa],
  },
  {
    TableName: 'Pagamento',
    extraAttrs: [{ AttributeName: 'empresaId', AttributeType: 'S' }],
    gsis: [gsiEmpresa],
  },
  { TableName: 'Empresa' },
  {
    TableName: 'Recarga',
    extraAttrs: [
      { AttributeName: 'empresaId', AttributeType: 'S' },
      { AttributeName: 'criadoEm', AttributeType: 'S' },
    ],
    gsis: [gsiEmpresaPorData],
  },
  {
    TableName: 'ConsumoCredito',
    extraAttrs: [
      { AttributeName: 'empresaId', AttributeType: 'S' },
      { AttributeName: 'criadoEm', AttributeType: 'S' },
    ],
    gsis: [gsiEmpresaPorData],
  },
  {
    TableName: 'UsuarioAutorizado',
    extraAttrs: [
      { AttributeName: 'email', AttributeType: 'S' },
      { AttributeName: 'empresaId', AttributeType: 'S' },
    ],
    gsis: [
      {
        IndexName: 'email-index',
        KeySchema: [{ AttributeName: 'email', KeyType: 'HASH' }],
        Projection: { ProjectionType: 'ALL' },
      },
      gsiEmpresa,
    ],
  },
]

async function existentes() {
  const res = await client.send(new ListTablesCommand({}))
  return new Set(res.TableNames ?? [])
}

async function criar(def) {
  const attrs = [{ AttributeName: 'id', AttributeType: 'S' }, ...(def.extraAttrs ?? [])]
  const params = {
    TableName: def.TableName,
    AttributeDefinitions: attrs,
    KeySchema: [{ AttributeName: 'id', KeyType: 'HASH' }],
    BillingMode: 'PAY_PER_REQUEST',
  }
  if (def.gsis) params.GlobalSecondaryIndexes = def.gsis
  await client.send(new CreateTableCommand(params))
  console.log(`✓ Tabela criada: ${def.TableName}`)
}

async function main() {
  console.log(`DynamoDB Local em ${ENDPOINT}`)
  const jaExistem = await existentes()
  for (const def of tabelas) {
    if (jaExistem.has(def.TableName)) {
      console.log(`• Já existe: ${def.TableName}`)
      continue
    }
    await criar(def)
  }
  console.log('Concluído.')
}

main().catch((e) => {
  console.error('Erro ao criar tabelas:', e.message)
  process.exit(1)
})
