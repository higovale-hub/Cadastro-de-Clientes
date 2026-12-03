import { describe, it, expect, vi } from 'vitest'
import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb'
import {
  executarEnvioLembreteWhatsapp,
  type EnvEnviarWhatsapp,
} from '../../amplify/functions/enviar-whatsapp/handler'

const ENV_BASE: EnvEnviarWhatsapp = {
  EMPRESA_TABLE_NAME: 'Empresa-test',
  USUARIO_TABLE_NAME: 'Usuario-test',
  CONSUMO_TABLE_NAME: 'Consumo-test',
  PARCELA_TABLE_NAME: 'Parcela-test',
  CLIENTE_TABLE_NAME: 'Cliente-test',
  DIVIDA_TABLE_NAME: 'Divida-test',
}

function criarDocPadrao(overrides: { saldo?: number; parcelaEmpresa?: string; ultimoLembreteEm?: string } = {}) {
  const send = vi.fn(async (cmd: unknown) => {
    const nome = (cmd as { constructor?: { name?: string } })?.constructor?.name
    const input = (cmd as { input?: { TableName?: string; Key?: { id: string } } })?.input
    if (nome === 'ScanCommand') {
      return { Items: [{ id: 'u1', empresaId: 'emp-1', email: 'op@loja.com', papel: 'operador' }] }
    }
    if (nome === 'GetCommand') {
      if (input?.TableName === ENV_BASE.PARCELA_TABLE_NAME) {
        return {
          Item: {
            id: 'parc-1',
            empresaId: overrides.parcelaEmpresa ?? 'emp-1',
            dividaId: 'div-1',
            clienteId: 'cli-1',
            numero: 2,
            valor: 120,
            vencimento: '2026-12-03',
            status: 'aberta',
            ultimoLembreteEm: overrides.ultimoLembreteEm ?? null,
          },
        }
      }
      if (input?.TableName === ENV_BASE.EMPRESA_TABLE_NAME) {
        return { Item: { id: 'emp-1', nome: 'Loja A', saldoCreditos: overrides.saldo ?? 5 } }
      }
      if (input?.TableName === ENV_BASE.CLIENTE_TABLE_NAME) {
        return { Item: { id: 'cli-1', empresaId: 'emp-1', nomeCompleto: 'Maria', telefone: '(11) 98888-7777' } }
      }
      if (input?.TableName === ENV_BASE.DIVIDA_TABLE_NAME) {
        return { Item: { id: 'div-1', empresaId: 'emp-1', descricao: 'Plano mensal', recorrente: true } }
      }
    }
    if (nome === 'TransactWriteCommand') return {}
    return {}
  })
  return { doc: { send } as unknown as DynamoDBDocumentClient, send }
}

describe('Lambda enviar-whatsapp (SEC-03)', () => {
  const agora = new Date('2026-12-03T15:00:00.000Z')

  it('bloqueia acesso cross-tenant quando a parcela pertence a outra empresa', async () => {
    const { doc, send } = criarDocPadrao({ parcelaEmpresa: 'emp-outra' })

    await expect(
      executarEnvioLembreteWhatsapp(
        { arguments: { parcelaId: 'parc-1' }, identity: { claims: { email: 'op@loja.com' } } },
        doc,
        ENV_BASE,
        vi.fn() as unknown as typeof fetch,
        agora,
      ),
    ).rejects.toThrow(/Parcela não encontrada/i)

    const tx = send.mock.calls.find(
      ([c]) => (c as { constructor?: { name?: string } })?.constructor?.name === 'TransactWriteCommand',
    )
    expect(tx).toBeUndefined()
  })

  it('dispara Meta Cloud API e executa débito condicional atômico (saldoCreditos >= :custo) no DynamoDB', async () => {
    const { doc, send } = criarDocPadrao({ saldo: 5 })
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 })

    const res = await executarEnvioLembreteWhatsapp(
      { arguments: { parcelaId: 'parc-1' }, identity: { claims: { email: 'op@loja.com' } } },
      doc,
      {
        ...ENV_BASE,
        WHATSAPP_API_URL: 'https://graph.facebook.com/v20.0/123456/messages',
        WHATSAPP_ACCESS_TOKEN: 'meta-token-seguro',
      },
      fetchMock as unknown as typeof fetch,
      agora,
    )

    expect(res.modo).toBe('api')
    expect(res.novoSaldo).toBe(4)
    expect(res.linkWhatsapp).toBeNull()
    expect(fetchMock).toHaveBeenCalledWith(
      'https://graph.facebook.com/v20.0/123456/messages',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer meta-token-seguro' }),
      }),
    )

    const tx = send.mock.calls.find(
      ([c]) => (c as { constructor?: { name?: string } })?.constructor?.name === 'TransactWriteCommand',
    )?.[0] as {
      input: { TransactItems: Array<{ Update?: { ConditionExpression?: string } }> }
    }
    expect(tx.input.TransactItems[0].Update?.ConditionExpression).toContain('saldoCreditos >= :custo')
  })

  it('não debita crédito quando a Meta Cloud API rejeita o disparo (HTTP 500)', async () => {
    const { doc, send } = criarDocPadrao({ saldo: 5 })
    const fetchMock = vi.fn().mockResolvedValue({ ok: false, status: 500 })

    await expect(
      executarEnvioLembreteWhatsapp(
        { arguments: { parcelaId: 'parc-1' }, identity: { claims: { email: 'op@loja.com' } } },
        doc,
        {
          ...ENV_BASE,
          WHATSAPP_API_URL: 'https://graph.facebook.com/v20.0/123456/messages',
          WHATSAPP_ACCESS_TOKEN: 'meta-token-seguro',
        },
        fetchMock as unknown as typeof fetch,
        agora,
      ),
    ).rejects.toThrow(/Nenhum crédito foi debitado/i)

    const tx = send.mock.calls.find(
      ([c]) => (c as { constructor?: { name?: string } })?.constructor?.name === 'TransactWriteCommand',
    )
    expect(tx).toBeUndefined()
  })

  it('bloqueia quando saldo é 0 sem chamar a API externa', async () => {
    const { doc } = criarDocPadrao({ saldo: 0 })
    const fetchMock = vi.fn()

    await expect(
      executarEnvioLembreteWhatsapp(
        { arguments: { parcelaId: 'parc-1' }, identity: { claims: { email: 'op@loja.com' } } },
        doc,
        {
          ...ENV_BASE,
          WHATSAPP_API_URL: 'https://graph.facebook.com/v20.0/123456/messages',
          WHATSAPP_ACCESS_TOKEN: 'meta-token-seguro',
        },
        fetchMock as unknown as typeof fetch,
        agora,
      ),
    ).rejects.toThrow(/Saldo de créditos extras insuficiente/i)

    expect(fetchMock).not.toHaveBeenCalled()
  })
})
