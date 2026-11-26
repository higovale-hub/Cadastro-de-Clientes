import { DynamoDBClient } from '@aws-sdk/client-dynamodb'
import {
  DynamoDBDocumentClient,
  ScanCommand,
  type ScanCommandOutput,
  PutCommand,
  DeleteCommand,
  QueryCommand,
  type QueryCommandOutput,
  GetCommand,
} from '@aws-sdk/lib-dynamodb'
import { DYNAMO_CREDENCIAIS, DYNAMO_ENDPOINT, DYNAMO_REGION, TABELAS } from './dynamoConfig'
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

// Adapter de simulação: fala com o DynamoDB Local (Docker) via SDK v3.
// Persistência real, sem custo e sem conta AWS. Ver DESIGN_SIMULACAO.md.
export class DynamoLocalAdapter implements CloudAdapter {
  readonly nome = 'dynamo-local'
  private doc: DynamoDBDocumentClient

  constructor() {
    const client = new DynamoDBClient({
      endpoint: DYNAMO_ENDPOINT,
      region: DYNAMO_REGION,
      credentials: DYNAMO_CREDENCIAIS,
    })
    this.doc = DynamoDBDocumentClient.from(client, {
      marshallOptions: { removeUndefinedValues: true },
    })
  }

  private async scanTudo<T>(tabela: string, empresaId?: string): Promise<T[]> {
    const itens: T[] = []
    let ExclusiveStartKey: Record<string, unknown> | undefined = undefined
    do {
      const res: ScanCommandOutput = await this.doc.send(
        new ScanCommand({
          TableName: tabela,
          ExclusiveStartKey,
          ...(empresaId
            ? {
                FilterExpression: 'empresaId = :emp',
                ExpressionAttributeValues: { ':emp': empresaId },
              }
            : {}),
        }),
      )
      itens.push(...((res.Items ?? []) as T[]))
      ExclusiveStartKey = res.LastEvaluatedKey
    } while (ExclusiveStartKey)
    return itens
  }

  // Quando empresaId é informado, prefere QueryCommand no GSI "empresaId-index".
  // Se a tabela local ainda não possuir esse índice (instância antiga), faz
  // fallback transparente para ScanCommand filtrado.
  private async listarPorEmpresa<T>(tabela: string, empresaId?: string): Promise<T[]> {
    if (!empresaId) return this.scanTudo<T>(tabela)
    try {
      const itens: T[] = []
      let ExclusiveStartKey: Record<string, unknown> | undefined = undefined
      do {
        const res: QueryCommandOutput = await this.doc.send(
          new QueryCommand({
            TableName: tabela,
            IndexName: 'empresaId-index',
            KeyConditionExpression: 'empresaId = :emp',
            ExpressionAttributeValues: { ':emp': empresaId },
            ExclusiveStartKey,
          }),
        )
        itens.push(...((res.Items ?? []) as T[]))
        ExclusiveStartKey = res.LastEvaluatedKey
      } while (ExclusiveStartKey)
      return itens
    } catch {
      return this.scanTudo<T>(tabela, empresaId)
    }
  }

  private async put(tabela: string, item: Record<string, unknown>): Promise<void> {
    await this.doc.send(new PutCommand({ TableName: tabela, Item: item }))
  }

  // ---- Listagens ----
  listarClientes(empresaId?: string): Promise<ClienteRemoto[]> {
    return this.listarPorEmpresa<ClienteRemoto>(TABELAS.Cliente, empresaId)
  }
  listarDividas(empresaId?: string): Promise<DividaRemota[]> {
    return this.listarPorEmpresa<DividaRemota>(TABELAS.Divida, empresaId)
  }
  listarParcelas(empresaId?: string): Promise<ParcelaRemota[]> {
    return this.listarPorEmpresa<ParcelaRemota>(TABELAS.Parcela, empresaId)
  }
  listarPagamentos(empresaId?: string): Promise<PagamentoRemoto[]> {
    return this.listarPorEmpresa<PagamentoRemoto>(TABELAS.Pagamento, empresaId)
  }
  listarUsuariosAutorizados(empresaId?: string): Promise<UsuarioAutorizadoRemoto[]> {
    return this.listarPorEmpresa<UsuarioAutorizadoRemoto>(TABELAS.UsuarioAutorizado, empresaId)
  }

  // ---- Upserts (PutCommand já é upsert no DynamoDB) ----
  async salvarCliente(item: ClienteRemoto): Promise<void> {
    await this.put(TABELAS.Cliente, { ...item })
  }
  async salvarDivida(item: DividaRemota): Promise<void> {
    await this.put(TABELAS.Divida, { ...item })
  }
  async salvarParcela(item: ParcelaRemota): Promise<void> {
    await this.put(TABELAS.Parcela, { ...item })
  }
  async deletarParcela(id: string): Promise<void> {
    await this.doc.send(new DeleteCommand({ TableName: TABELAS.Parcela, Key: { id } }))
  }
  async criarPagamento(item: PagamentoRemoto): Promise<void> {
    // Pagamento é imutável; Put idempotente pela chave id.
    await this.put(TABELAS.Pagamento, { ...item })
  }

  // ---- Empresas / créditos ----
  async obterEmpresa(id: string): Promise<EmpresaRemota | null> {
    const res = await this.doc.send(new GetCommand({ TableName: TABELAS.Empresa, Key: { id } }))
    return (res.Item as EmpresaRemota | undefined) ?? null
  }
  listarEmpresas(): Promise<EmpresaRemota[]> {
    return this.scanTudo<EmpresaRemota>(TABELAS.Empresa)
  }
  async salvarEmpresa(item: EmpresaRemota): Promise<void> {
    await this.put(TABELAS.Empresa, { ...item })
  }
  async removerEmpresa(id: string): Promise<void> {
    await this.doc.send(new DeleteCommand({ TableName: TABELAS.Empresa, Key: { id } }))
  }
  listarRecargas(empresaId?: string): Promise<RecargaRemota[]> {
    return this.listarPorEmpresa<RecargaRemota>(TABELAS.Recarga, empresaId)
  }
  async criarRecarga(item: RecargaRemota): Promise<void> {
    await this.put(TABELAS.Recarga, { ...item })
  }
  listarConsumos(empresaId?: string): Promise<ConsumoCreditoRemoto[]> {
    return this.listarPorEmpresa<ConsumoCreditoRemoto>(TABELAS.ConsumoCredito, empresaId)
  }
  async criarConsumo(item: ConsumoCreditoRemoto): Promise<void> {
    await this.put(TABELAS.ConsumoCredito, { ...item })
  }

  // ---- UsuarioAutorizado ----
  async buscarUsuarioPorEmail(email: string): Promise<UsuarioAutorizadoRemoto | null> {
    // Usa o índice global por email (criado no bootstrap das tabelas).
    const res = await this.doc.send(
      new QueryCommand({
        TableName: TABELAS.UsuarioAutorizado,
        IndexName: 'email-index',
        KeyConditionExpression: 'email = :e',
        ExpressionAttributeValues: { ':e': email.trim().toLowerCase() },
      }),
    )
    const itens = (res.Items ?? []) as UsuarioAutorizadoRemoto[]
    return itens[0] ?? null
  }
  async criarUsuarioAutorizado(item: UsuarioAutorizadoRemoto): Promise<void> {
    await this.put(TABELAS.UsuarioAutorizado, { ...item })
  }
  async removerUsuarioAutorizado(id: string): Promise<void> {
    await this.doc.send(new DeleteCommand({ TableName: TABELAS.UsuarioAutorizado, Key: { id } }))
  }
}
