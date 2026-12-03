import { defineFunction } from '@aws-amplify/backend'

// Lambda de operações privilegiadas/multi-tenant (SEC-01 e SEC-02).
// Agrupada em 'data' para evitar dependência circular ao acessar as tabelas DynamoDB.
export const segurancaTenant = defineFunction({
  name: 'seguranca-tenant',
  entry: './handler.ts',
  resourceGroupName: 'data',
  runtime: 20,
  timeoutSeconds: 15,
  memoryMB: 256,
})
