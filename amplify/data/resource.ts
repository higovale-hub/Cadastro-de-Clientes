import { type ClientSchema, a, defineData } from '@aws-amplify/backend'
import { segurancaTenant } from '../functions/seguranca-tenant/resource'
import { enviarWhatsapp } from '../functions/enviar-whatsapp/resource'

// Schema de dados (AppSync + DynamoDB). Multi-tenant: entidades de negócio
// carregam empresaId indexado via GSI (.secondaryIndexes) para consultas
// eficientes sem Full Table Scan. Ver docs/ARQUITETURA_BACKEND.md.
//
// Autorização endurecida (SEC-01, SEC-02, SEC-03):
// - Grupo Cognito "admin" (super-admin/backoffice): acesso total.
// - Empresa, Recarga, ConsumoCredito e UsuarioAutorizado: usuários comuns têm
//   SOMENTE LEITURA no AppSync; todas as mutações sensíveis passam por Custom
//   Mutations respaldadas por AWS Lambda com validação de JWT Cognito,
//   isolamento multi-tenant server-side e débito condicional atômico no DynamoDB.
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
    .authorization((allow) => [allow.group('admin'), allow.authenticated().to(['read'])]),

  Recarga: a
    .model({
      empresaId: a.id().required(),
      creditos: a.integer().required(),
      valorReais: a.float().required(),
      origem: a.string().required(),
      criadoEm: a.string().required(),
    })
    .secondaryIndexes((index) => [index('empresaId').sortKeys(['criadoEm'])])
    .authorization((allow) => [allow.group('admin'), allow.authenticated().to(['read'])]),

  ConsumoCredito: a
    .model({
      empresaId: a.id().required(),
      creditos: a.integer().required(),
      motivo: a.string().required(),
      referenciaId: a.string(),
      criadoEm: a.string().required(),
    })
    .secondaryIndexes((index) => [index('empresaId').sortKeys(['criadoEm'])])
    .authorization((allow) => [allow.group('admin'), allow.authenticated().to(['read'])]),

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
  // Escrita restrita ao grupo admin ou às Custom Mutations da Lambda segurancaTenant.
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
    .authorization((allow) => [allow.group('admin'), allow.authenticated().to(['read'])]),

  // ---------- Custom Types & Mutations Seguras (SEC-01, SEC-02, SEC-03) ----------
  ResultadoAutoCadastro: a.customType({
    empresaId: a.id().required(),
    plano: a.string().required(),
    saldoCreditos: a.integer().required(),
  }),

  ResultadoConsumoCredito: a.customType({
    ok: a.boolean().required(),
    consumoId: a.id().required(),
    novoSaldo: a.integer().required(),
  }),

  ResultadoAutorizarUsuario: a.customType({
    id: a.id().required(),
    empresaId: a.id().required(),
    email: a.string().required(),
    papel: a.string().required(),
  }),

  ResultadoRemoverUsuario: a.customType({
    ok: a.boolean().required(),
    id: a.id().required(),
  }),

  ResultadoLembreteWhatsapp: a.customType({
    modo: a.string().required(),
    enviadoEm: a.string().required(),
    novoSaldo: a.integer().required(),
    mensagem: a.string().required(),
    linkWhatsapp: a.string(),
  }),

  autoCadastrarEmpresa: a
    .mutation()
    .arguments({
      nomeEmpresa: a.string().required(),
      documento: a.string(),
      nomeAdmin: a.string(),
    })
    .returns(a.ref('ResultadoAutoCadastro'))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(segurancaTenant)),

  consumirCreditosEmpresa: a
    .mutation()
    .arguments({
      consumoId: a.id().required(),
      creditos: a.integer().required(),
      motivo: a.string().required(),
      referenciaId: a.string(),
      empresaId: a.id(),
    })
    .returns(a.ref('ResultadoConsumoCredito'))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(segurancaTenant)),

  autorizarUsuarioEmpresa: a
    .mutation()
    .arguments({
      email: a.string().required(),
      nome: a.string(),
      papel: a.string().required(),
      empresaId: a.id(),
    })
    .returns(a.ref('ResultadoAutorizarUsuario'))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(segurancaTenant)),

  removerUsuarioEmpresa: a
    .mutation()
    .arguments({
      usuarioId: a.id().required(),
    })
    .returns(a.ref('ResultadoRemoverUsuario'))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(segurancaTenant)),

  enviarLembreteWhatsapp: a
    .mutation()
    .arguments({
      parcelaId: a.id().required(),
      empresaId: a.id(),
    })
    .returns(a.ref('ResultadoLembreteWhatsapp'))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(enviarWhatsapp)),
})

export type Schema = ClientSchema<typeof schema>

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: 'userPool',
  },
})
