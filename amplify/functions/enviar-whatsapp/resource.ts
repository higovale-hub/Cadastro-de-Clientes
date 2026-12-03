import { defineFunction } from '@aws-amplify/backend'

// Lambda de envio de lembrete WhatsApp (SEC-03): valida JWT Cognito, isolamento
// multi-tenant, chama Meta Cloud API (quando configurada via env) e executa débito
// condicional atômico (saldoCreditos >= 1) diretamente no DynamoDB.
export const enviarWhatsapp = defineFunction({
  name: 'enviar-whatsapp',
  entry: './handler.ts',
  resourceGroupName: 'data',
  runtime: 20,
  timeoutSeconds: 20,
  memoryMB: 256,
})
