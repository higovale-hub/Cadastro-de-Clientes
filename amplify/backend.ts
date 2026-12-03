import { defineBackend } from '@aws-amplify/backend'
import { auth } from './auth/resource'
import { data } from './data/resource'
import { segurancaTenant } from './functions/seguranca-tenant/resource'
import { enviarWhatsapp } from './functions/enviar-whatsapp/resource'

// Ponto de entrada do backend Amplify Gen 2.
// Provisiona Cognito (auth), AppSync + DynamoDB (data) e as Lambdas seguras
// de multi-tenant/créditos (SEC-01/SEC-02) e WhatsApp (SEC-03) com princípio
// do menor privilégio por tabela.
const backend = defineBackend({
  auth,
  data,
  segurancaTenant,
  enviarWhatsapp,
})

const { tables } = backend.data.resources

// Permissões mínimas e nomes das tabelas para a Lambda segurancaTenant
tables.Empresa.grantReadWriteData(backend.segurancaTenant.resources.lambda)
tables.UsuarioAutorizado.grantReadWriteData(backend.segurancaTenant.resources.lambda)
tables.ConsumoCredito.grantReadWriteData(backend.segurancaTenant.resources.lambda)

backend.segurancaTenant.addEnvironment('EMPRESA_TABLE_NAME', tables.Empresa.tableName)
backend.segurancaTenant.addEnvironment('USUARIO_TABLE_NAME', tables.UsuarioAutorizado.tableName)
backend.segurancaTenant.addEnvironment('CONSUMO_TABLE_NAME', tables.ConsumoCredito.tableName)

// Permissões mínimas e nomes das tabelas para a Lambda enviarWhatsapp (SEC-03)
tables.Empresa.grantReadWriteData(backend.enviarWhatsapp.resources.lambda)
tables.Parcela.grantReadWriteData(backend.enviarWhatsapp.resources.lambda)
tables.ConsumoCredito.grantReadWriteData(backend.enviarWhatsapp.resources.lambda)
tables.UsuarioAutorizado.grantReadData(backend.enviarWhatsapp.resources.lambda)
tables.Cliente.grantReadData(backend.enviarWhatsapp.resources.lambda)
tables.Divida.grantReadData(backend.enviarWhatsapp.resources.lambda)

backend.enviarWhatsapp.addEnvironment('EMPRESA_TABLE_NAME', tables.Empresa.tableName)
backend.enviarWhatsapp.addEnvironment('USUARIO_TABLE_NAME', tables.UsuarioAutorizado.tableName)
backend.enviarWhatsapp.addEnvironment('CONSUMO_TABLE_NAME', tables.ConsumoCredito.tableName)
backend.enviarWhatsapp.addEnvironment('PARCELA_TABLE_NAME', tables.Parcela.tableName)
backend.enviarWhatsapp.addEnvironment('CLIENTE_TABLE_NAME', tables.Cliente.tableName)
backend.enviarWhatsapp.addEnvironment('DIVIDA_TABLE_NAME', tables.Divida.tableName)
