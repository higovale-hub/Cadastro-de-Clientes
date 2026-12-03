import { describe, it, expect, vi } from 'vitest'
import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb'
import {
  executarOperacaoSeguraTenant,
  type EnvSegurancaTenant,
} from '../../amplify/functions/seguranca-tenant/handler'

const ENV: EnvSegurancaTenant = {
  EMPRESA_TABLE_NAME: 'Empresa-test',
  USUARIO_TABLE_NAME: 'Usuario-test',
  CONSUMO_TABLE_NAME: 'Consumo-test',
}

function criarFakeDoc(responder: (cmd: unknown) => unknown): {
  doc: DynamoDBDocumentClient
  send: ReturnType<typeof vi.fn>
} {
  const send = vi.fn(async (cmd: unknown) => responder(cmd))
  return { doc: { send } as unknown as DynamoDBDocumentClient, send }
}

describe('Lambda seguranca-tenant (SEC-01 e SEC-02)', () => {
  it('rejeita requisição sem e-mail verificado no JWT Cognito', async () => {
    const { doc } = criarFakeDoc(() => ({}))
    await expect(
      executarOperacaoSeguraTenant(
        { info: { fieldName: 'autoCadastrarEmpresa' }, arguments: { nomeEmpresa: 'X' }, identity: null },
        doc,
        ENV,
      ),
    ).rejects.toThrow(/Sessão Cognito inválida/i)
  })

  it('autoCadastrarEmpresa força plano gratis, saldo 0 e cria Empresa + Usuario em transação atômica', async () => {
    const { doc, send } = criarFakeDoc((cmd: unknown) => {
      const nome = (cmd as { constructor?: { name?: string } })?.constructor?.name
      if (nome === 'ScanCommand') return { Items: [] }
      if (nome === 'TransactWriteCommand') return {}
      return {}
    })

    const res = (await executarOperacaoSeguraTenant(
      {
        info: { fieldName: 'autoCadastrarEmpresa' },
        arguments: { nomeEmpresa: 'Loja Nova', documento: '12.345.678/0001-99' },
        identity: { claims: { email: 'Novo@Loja.com' } },
      },
      doc,
      ENV,
    )) as { empresaId: string; plano: string; saldoCreditos: number }

    expect(res.plano).toBe('gratis')
    expect(res.saldoCreditos).toBe(0)

    const chamadaTx = send.mock.calls.find(
      ([c]) => (c as { constructor?: { name?: string } })?.constructor?.name === 'TransactWriteCommand',
    )?.[0] as { input: { TransactItems: Array<{ Put?: { Item: Record<string, unknown> } }> } }

    expect(chamadaTx).toBeDefined()
    const itemEmpresa = chamadaTx.input.TransactItems[0].Put?.Item
    const itemUsuario = chamadaTx.input.TransactItems[1].Put?.Item
    expect(itemEmpresa).toMatchObject({
      nome: 'Loja Nova',
      plano: 'gratis',
      statusAssinatura: 'ativa',
      valorMensal: 0,
      saldoCreditos: 0,
    })
    expect(itemUsuario).toMatchObject({
      email: 'novo@loja.com',
      papel: 'admin_empresa',
      empresaId: res.empresaId,
    })
  })

  it('consumirCreditosEmpresa deriva empresaId do JWT e aplica ConditionExpression saldoCreditos >= :qtd', async () => {
    const { doc, send } = criarFakeDoc((cmd: unknown) => {
      const nome = (cmd as { constructor?: { name?: string } })?.constructor?.name
      if (nome === 'ScanCommand') {
        return { Items: [{ id: 'u1', empresaId: 'emp-real', email: 'op@loja.com', papel: 'operador' }] }
      }
      if (nome === 'TransactWriteCommand') return {}
      if (nome === 'GetCommand') return { Item: { id: 'emp-real', saldoCreditos: 4 } }
      return {}
    })

    const res = (await executarOperacaoSeguraTenant(
      {
        info: { fieldName: 'consumirCreditosEmpresa' },
        arguments: {
          consumoId: 'cons-1',
          creditos: 1,
          motivo: 'lembrete_whatsapp',
          referenciaId: 'parc-1',
          empresaId: 'emp-vitima-outra', // ignorado para não-admin!
        },
        identity: { claims: { email: 'op@loja.com' }, groups: [] },
      },
      doc,
      ENV,
    )) as { ok: boolean; novoSaldo: number }

    expect(res.ok).toBe(true)
    expect(res.novoSaldo).toBe(4)

    const tx = send.mock.calls.find(
      ([c]) => (c as { constructor?: { name?: string } })?.constructor?.name === 'TransactWriteCommand',
    )?.[0] as {
      input: { TransactItems: Array<{ Update?: { Key: { id: string }; ConditionExpression: string } }> }
    }
    expect(tx.input.TransactItems[0].Update?.Key.id).toBe('emp-real')
    expect(tx.input.TransactItems[0].Update?.ConditionExpression).toContain('saldoCreditos >= :qtd')
  })

  it('autorizarUsuarioEmpresa bloqueia operador comum e removerUsuarioEmpresa bloqueia cross-tenant', async () => {
    const { doc } = criarFakeDoc((cmd: unknown) => {
      const nome = (cmd as { constructor?: { name?: string } })?.constructor?.name
      if (nome === 'ScanCommand') {
        return { Items: [{ id: 'u1', empresaId: 'emp-1', email: 'op@loja.com', papel: 'operador' }] }
      }
      if (nome === 'GetCommand') {
        return { Item: { id: 'u-outro', empresaId: 'emp-2', email: 'vitima@outra.com', papel: 'operador' } }
      }
      return {}
    })

    await expect(
      executarOperacaoSeguraTenant(
        {
          info: { fieldName: 'autorizarUsuarioEmpresa' },
          arguments: { email: 'novo@loja.com', papel: 'admin_empresa' },
          identity: { claims: { email: 'op@loja.com' }, groups: [] },
        },
        doc,
        ENV,
      ),
    ).rejects.toThrow(/Apenas administradores/i)

    await expect(
      executarOperacaoSeguraTenant(
        {
          info: { fieldName: 'removerUsuarioEmpresa' },
          arguments: { usuarioId: 'u-outro' },
          identity: { claims: { email: 'op@loja.com' }, groups: [] },
        },
        doc,
        ENV,
      ),
    ).rejects.toThrow(/Sem permissão/i)
  })

  it('consumirCreditosEmpresa aceita motivo edicao_divida, trata saldo insuficiente e é idempotente por consumoId', async () => {
    const { doc: docOk, send: sendOk } = criarFakeDoc((cmd: unknown) => {
      const nome = (cmd as { constructor?: { name?: string } })?.constructor?.name
      if (nome === 'ScanCommand') {
        return { Items: [{ id: 'u1', empresaId: 'emp-1', email: 'op@loja.com', papel: 'operador' }] }
      }
      if (nome === 'TransactWriteCommand') return {}
      if (nome === 'GetCommand') return { Item: { id: 'emp-1', saldoCreditos: 9 } }
      return {}
    })

    const resOk = (await executarOperacaoSeguraTenant(
      {
        info: { fieldName: 'consumirCreditosEmpresa' },
        arguments: {
          consumoId: 'cons-ed-1',
          creditos: 1,
          motivo: 'edicao_divida',
          referenciaId: 'div-42',
        },
        identity: { claims: { email: 'op@loja.com' }, groups: [] },
      },
      docOk,
      ENV,
    )) as { ok: boolean; novoSaldo: number; consumoId: string }

    expect(resOk).toMatchObject({ ok: true, novoSaldo: 9, consumoId: 'cons-ed-1' })
    const tx = sendOk.mock.calls.find(
      ([c]) => (c as { constructor?: { name?: string } })?.constructor?.name === 'TransactWriteCommand',
    )?.[0] as {
      input: { TransactItems: Array<{ Put?: { Item: Record<string, unknown> } }> }
    }
    expect(tx.input.TransactItems[1].Put?.Item).toMatchObject({
      motivo: 'edicao_divida',
      referenciaId: 'div-42',
      creditos: 1,
    })

    // Retentativa idempotente: TransactWrite falha porque consumo já existe -> retorna sucesso sem debitar de novo
    const { doc: docIdemp } = criarFakeDoc((cmd: unknown) => {
      const nome = (cmd as { constructor?: { name?: string } })?.constructor?.name
      if (nome === 'ScanCommand') {
        return { Items: [{ id: 'u1', empresaId: 'emp-1', email: 'op@loja.com', papel: 'operador' }] }
      }
      if (nome === 'TransactWriteCommand') {
        const err = new Error('TransactionCanceledException')
        err.name = 'TransactionCanceledException'
        throw err
      }
      if (nome === 'GetCommand') {
        const input = (cmd as { input: { TableName: string } }).input
        if (input.TableName === 'Consumo-test') {
          return { Item: { id: 'cons-ed-1', empresaId: 'emp-1' } }
        }
        return { Item: { id: 'emp-1', saldoCreditos: 9 } }
      }
      return {}
    })

    const resIdemp = (await executarOperacaoSeguraTenant(
      {
        info: { fieldName: 'consumirCreditosEmpresa' },
        arguments: {
          consumoId: 'cons-ed-1',
          creditos: 1,
          motivo: 'edicao_divida',
          referenciaId: 'div-42',
        },
        identity: { claims: { email: 'op@loja.com' }, groups: [] },
      },
      docIdemp,
      ENV,
    )) as { ok: boolean; novoSaldo: number }
    expect(resIdemp).toMatchObject({ ok: true, novoSaldo: 9 })

    // Saldo insuficiente real: TransactWrite falha e consumoId não existe -> lança erro
    const { doc: docSemSaldo } = criarFakeDoc((cmd: unknown) => {
      const nome = (cmd as { constructor?: { name?: string } })?.constructor?.name
      if (nome === 'ScanCommand') {
        return { Items: [{ id: 'u1', empresaId: 'emp-1', email: 'op@loja.com', papel: 'operador' }] }
      }
      if (nome === 'TransactWriteCommand') {
        const err = new Error('TransactionCanceledException')
        err.name = 'TransactionCanceledException'
        throw err
      }
      if (nome === 'GetCommand') return { Item: undefined }
      return {}
    })

    await expect(
      executarOperacaoSeguraTenant(
        {
          info: { fieldName: 'consumirCreditosEmpresa' },
          arguments: {
            consumoId: 'cons-ed-2',
            creditos: 1,
            motivo: 'edicao_divida',
            referenciaId: 'div-42',
          },
          identity: { claims: { email: 'op@loja.com' }, groups: [] },
        },
        docSemSaldo,
        ENV,
      ),
    ).rejects.toThrow(/Saldo de créditos insuficiente/i)
  })
})
