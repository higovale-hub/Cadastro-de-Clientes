import { type ClientSchema, a, defineData } from '@aws-amplify/backend'

// Schema de dados (AppSync + DynamoDB). Multi-tenant: entidades de negócio
// carregam empresaId indexado via GSI (.secondaryIndexes) para consultas
// eficientes sem Full Table Scan. Ver docs/ARQUITETURA_BACKEND.md.
//
// Autorização:
// - Grupo Cognito "admin" (super-admin/backoffice): acesso total.
// - Usuários autenticados (empresas): isolamento por empresaId aplicado nas
//   queries e sync; entidades imutáveis de auditoria (Pagamento, ConsumoCredito)
//   permitem apenas read/create para não-admins (proíbem update/delete).
const schema = a.schema({
  Empresa: a
    .model({
      nome: a.string().required(),
      documento: a.string(),
      documentoBusca: a.string(),
      plano: a.enum(['gratis', 'essencial', 'profissional']),
      statusAssinatura: a.enum(['ativa', 'carencia', 'suspensa']),
      assinaturaValidaAte: a.string(),
      valorMensal: a.float(),
      saldoCreditos: a.integer().required(),
      criadoEm: a.string().required(),
      atualizadoEm: a.string().required(),
    })
    .authorization((allow) => [allow.group('admin'), allow.authenticated()]),

  Recarga: a
    .model({
      empresaId: a.id().required(),
      creditos: a.integer().required(),
      valorReais: a.float().required(),
      origem: a.string().required(),
      criadoEm: a.string().required(),
    })
    .secondaryIndexes((index) => [index('empresaId').sortKeys(['criadoEm'])])
    .authorization((allow) => [
      allow.group('admin'),
      allow.authenticated().to(['read', 'create']),
    ]),

  ConsumoCredito: a
    .model({
      empresaId: a.id().required(),
      creditos: a.integer().required(),
      motivo: a.string().required(),
      referenciaId: a.string(),
      criadoEm: a.string().required(),
    })
    .secondaryIndexes((index) => [index('empresaId').sortKeys(['criadoEm'])])
    .authorization((allow) => [
      allow.group('admin'),
      allow.authenticated().to(['read', 'create']),
    ]),

  Cliente: a
    .model({
      empresaId: a.id().required(),
      nomeCompleto: a.string().required(),
      nomeBusca: a.string().required(),
      telefone: a.string().required(),
      documento: a.string(),
      documentoBusca: a.string(),
      email: a.string(),
      endereco: a.string(),
      criadoEm: a.string().required(),
      atualizadoEm: a.string().required(),
    })
    .secondaryIndexes((index) => [index('empresaId')])
    .authorization((allow) => [allow.group('admin'), allow.authenticated()]),

  Divida: a
    .model({
      empresaId: a.id().required(),
      clienteId: a.id().required(),
      descricao: a.string(),
      valorTotal: a.float().required(),
      numeroParcelas: a.integer().required(),
      diaVencimento: a.integer().required(),
      primeiraData: a.string().required(),
      recorrente: a.boolean(),
      status: a.enum(['ativa', 'quitada']),
      criadoEm: a.string().required(),
      atualizadoEm: a.string().required(),
    })
    .secondaryIndexes((index) => [index('empresaId')])
    .authorization((allow) => [allow.group('admin'), allow.authenticated()]),

  Parcela: a
    .model({
      empresaId: a.id().required(),
      dividaId: a.id().required(),
      clienteId: a.id().required(),
      numero: a.integer().required(),
      valor: a.float().required(),
      vencimento: a.string().required(),
      status: a.enum(['aberta', 'paga']),
      pagoEm: a.string(),
      ultimoLembreteEm: a.string(),
      atualizadoEm: a.string().required(),
    })
    .secondaryIndexes((index) => [index('empresaId')])
    .authorization((allow) => [allow.group('admin'), allow.authenticated()]),

  Pagamento: a
    .model({
      empresaId: a.id().required(),
      parcelaId: a.id().required(),
      dividaId: a.id().required(),
      clienteId: a.id().required(),
      valorPago: a.float().required(),
      dataPagamento: a.string().required(),
    })
    .secondaryIndexes((index) => [index('empresaId')])
    .authorization((allow) => [
      allow.group('admin'),
      allow.authenticated().to(['read', 'create']),
    ]),

  // Usuários autorizados, vinculados a uma empresa.
  UsuarioAutorizado: a
    .model({
      empresaId: a.id().required(),
      email: a.string().required(),
      nome: a.string(),
      papel: a.enum(['admin_empresa', 'operador']),
      criadoEm: a.string().required(),
      criadoPor: a.string(),
    })
    .secondaryIndexes((index) => [index('email'), index('empresaId')])
    .authorization((allow) => [allow.group('admin'), allow.authenticated()]),
})

export type Schema = ClientSchema<typeof schema>

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: 'userPool',
  },
})
