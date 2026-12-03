import { useState } from 'react'
import { autoCadastrarEmpresaPropria } from '../aws/empresas'
import { formatBRL } from '../domain/money'
import { mascararDocumento, rotuloTipoDocumento } from '../domain/mascaras'
import { LISTA_PLANOS, PLANOS } from '../domain/planos'
import { validarDocumento } from '../domain/validacoes'
import { useAuth } from '../aws/auth'
import { Icone } from '../components/Icones'
import { LogoMarca } from '../components/LogoMarca'

// Criação de empresa pelo usuário já autenticado (auto-cadastro).
// Por segurança (SEC-02), toda conta criada por auto-cadastro inicia
// exclusivamente no plano Grátis (upgrades são feitos via Backoffice ou gateway).
export function CriarConta() {
  const { email, reavaliar, sair } = useAuth()
  const [nomeEmpresa, setNomeEmpresa] = useState('')
  const [documento, setDocumento] = useState('')
  const [nomeAdmin, setNomeAdmin] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  const planoInicial = PLANOS.gratis
  const planosUpgrade = LISTA_PLANOS.filter((p) => p.id !== 'gratis')

  function validar(): string | null {
    if (!nomeEmpresa.trim()) return 'Informe o nome da empresa.'
    if (!email) return 'Sessão inválida. Faça login novamente.'
    if (documento.trim() && !validarDocumento(documento)) return 'Documento inválido.'
    return null
  }

  async function criar() {
    const msg = validar()
    if (msg) {
      setErro(msg)
      return
    }
    setErro(null)
    setSalvando(true)
    try {
      await autoCadastrarEmpresaPropria({
        nomeEmpresa,
        documento,
        emailAdmin: email!,
        nomeAdmin,
      })
      // Reavalia o acesso: agora o e-mail pertence a uma empresa, então o
      // usuário passa a 'autorizado' e entra no app.
      await reavaliar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao criar conta.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <>
      <header className="app-header">
        <div className="header-esquerda">
          <LogoMarca size={30} className="header-logo" />
          <h1>Criar conta da empresa</h1>
        </div>
        <button className="voltar" onClick={() => void sair()} aria-label="Sair">
          Sair
        </button>
      </header>
      <div className="container">
        <div className="card card-aviso card-aviso-info">
          <Icone nome="usuario" size={18} />
          <div>
            Bem-vindo! Seu login foi <strong>{email}</strong>. Cadastre sua empresa para começar
            gratuitamente no plano <strong>{planoInicial.nome}</strong>.
          </div>
        </div>

        <div className="card">
          <div className="form-group">
            <label>
              Nome da empresa <span className="obrigatorio">*</span>
            </label>
            <input
              value={nomeEmpresa}
              onChange={(e) => setNomeEmpresa(e.target.value)}
              placeholder="Ex.: Loja do João"
              autoFocus
            />
          </div>

          <div className="form-group">
            <label>
              Documento (CPF/CNPJ)
              {rotuloTipoDocumento(documento) && (
                <span className="badge badge-quitada badge-inline">
                  {rotuloTipoDocumento(documento)}
                </span>
              )}
            </label>
            <input
              value={documento}
              onChange={(e) => setDocumento(mascararDocumento(e.target.value))}
              placeholder="CPF ou CNPJ"
              inputMode="numeric"
            />
          </div>

          <div className="form-group">
            <label>E-mail do administrador</label>
            <input value={email ?? ''} disabled />
            <div className="prevstandalone">É o e-mail com que você fez login.</div>
          </div>

          <div className="form-group form-group-compacto">
            <label>Seu nome (opcional)</label>
            <input value={nomeAdmin} onChange={(e) => setNomeAdmin(e.target.value)} />
          </div>
        </div>

        <div className="card">
          <div className="secao-titulo secao-titulo-topo">Plano inicial</div>
          <div className="pacote-lista espaco-base-md">
            <div className="pacote-opcao pacote-opcao-ativo">
              <span className="pacote-opcao-info">
                <strong>{planoInicial.nome}</strong>
                <div className="detalhe">{planoInicial.descricao}</div>
              </span>
              <span className="pacote-opcao-preco">Grátis</span>
            </div>
          </div>
          <div className="prevstandalone">
            Precisa de mais clientes, equipe maior ou cadastro em lote? Após criar sua conta,
            solicite o upgrade para{' '}
            {planosUpgrade
              .map((p) => `${p.nome} (${formatBRL(p.valorMensal)}/mês)`)
              .join(' ou ')}.
          </div>
        </div>

        {erro && (
          <div className="form-erro espaco-base-sm" role="alert">
            {erro}
          </div>
        )}

        <button className="btn btn-primario btn-bloco" onClick={criar} disabled={salvando}>
          {salvando ? 'Criando...' : 'Criar conta gratuita'}
        </button>
      </div>
    </>
  )
}
