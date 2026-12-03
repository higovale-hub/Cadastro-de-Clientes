import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Header } from '../components/Header'
import { useAuth } from '../aws/auth'
import { criarEmpresaComRecarga, PACOTES, type PacoteCredito } from '../aws/empresas'
import { formatBRL } from '../domain/money'
import { mascararDocumento, rotuloTipoDocumento } from '../domain/mascaras'
import {
  calcularNovaValidadeAssinatura,
  LISTA_PLANOS,
  PLANOS,
  type PlanoEmpresa,
} from '../domain/planos'
import { validarDocumento, validarEmail } from '../domain/validacoes'

// Opção A: o super-admin cria uma empresa pelo backoffice. Diferente da
// Opção C, aqui o super-admin informa o e-mail do administrador da empresa
// (que depois loga com esse Gmail para acessar).
export function NovaEmpresaBackoffice() {
  const { situacao } = useAuth()
  const navigate = useNavigate()
  const [nomeEmpresa, setNomeEmpresa] = useState('')
  const [documento, setDocumento] = useState('')
  const [emailAdmin, setEmailAdmin] = useState('')
  const [nomeAdmin, setNomeAdmin] = useState('')
  const [plano, setPlano] = useState<PlanoEmpresa>('essencial')
  const [assinaturaValidaAte, setAssinaturaValidaAte] = useState(() =>
    calcularNovaValidadeAssinatura(null, 30),
  )
  const [pacoteId, setPacoteId] = useState<string>('nenhum')
  const [erro, setErro] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)

  if (situacao !== 'super_admin') {
    return <Navigate to="/" replace />
  }

  const pacote: PacoteCredito | null = PACOTES.find((p) => p.id === pacoteId) ?? null

  function validar(): string | null {
    if (!nomeEmpresa.trim()) return 'Informe o nome da empresa.'
    if (!emailAdmin.trim() || !validarEmail(emailAdmin)) return 'Informe um e-mail válido.'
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
      await criarEmpresaComRecarga({
        nomeEmpresa,
        documento,
        emailAdmin,
        nomeAdmin,
        plano,
        assinaturaValidaAte: plano === 'gratis' ? null : assinaturaValidaAte,
        pacote,
      })
      navigate('/backoffice', { replace: true })
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao criar empresa.')
    } finally {
      setSalvando(false)
    }
  }

  return (
    <>
      <Header titulo="Criar empresa" mostrarVoltar />
      <div className="container">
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
            <label>
              E-mail do administrador (Google) <span className="obrigatorio">*</span>
            </label>
            <input
              value={emailAdmin}
              onChange={(e) => setEmailAdmin(e.target.value.trim())}
              placeholder="admin@empresa.com"
              inputMode="email"
            />
            <div className="prevstandalone">
              Esta pessoa fará login com este Gmail e será o administrador da empresa.
            </div>
          </div>

          <div className="form-group form-group-compacto">
            <label>Nome do administrador (opcional)</label>
            <input value={nomeAdmin} onChange={(e) => setNomeAdmin(e.target.value)} />
          </div>
        </div>

        <div className="card">
          <div className="secao-titulo secao-titulo-topo">Plano de assinatura mensal</div>
          <div className="pacote-lista espaco-base-md">
            {LISTA_PLANOS.map((pl) => {
              const ativo = plano === pl.id
              return (
                <label
                  key={pl.id}
                  className={`pacote-opcao${ativo ? ' pacote-opcao-ativo' : ''}`}
                >
                  <input
                    type="radio"
                    name="plano"
                    checked={ativo}
                    onChange={() => setPlano(pl.id)}
                  />
                  <span className="pacote-opcao-info">
                    <strong>{pl.nome}</strong>
                    <div className="detalhe">{pl.descricao}</div>
                  </span>
                  <span className="pacote-opcao-preco">
                    {pl.valorMensal === 0 ? 'Grátis' : `${formatBRL(pl.valorMensal)}/mês`}
                  </span>
                </label>
              )
            })}
          </div>
          {plano !== 'gratis' && (
            <div className="form-group form-group-compacto">
              <label>Assinatura válida até</label>
              <input
                type="date"
                value={assinaturaValidaAte}
                onChange={(e) => setAssinaturaValidaAte(e.target.value)}
              />
            </div>
          )}
        </div>

        <div className="card">
          <div className="secao-titulo secao-titulo-topo">
            Créditos extras iniciais (opcional — ex.: WhatsApp)
          </div>
          <div className="pacote-lista">
            <label
              className={`pacote-opcao${pacoteId === 'nenhum' ? ' pacote-opcao-ativo' : ''}`}
            >
              <input
                type="radio"
                name="pacote"
                checked={pacoteId === 'nenhum'}
                onChange={() => setPacoteId('nenhum')}
              />
              <span className="pacote-opcao-info">
                <strong>Sem créditos extras iniciais</strong>
                <div className="detalhe">Pode recarregar depois a qualquer momento.</div>
              </span>
              <span className="pacote-opcao-preco">R$ 0,00</span>
            </label>
            {PACOTES.map((p) => {
              const ativo = pacoteId === p.id
              return (
                <label
                  key={p.id}
                  className={`pacote-opcao${ativo ? ' pacote-opcao-ativo' : ''}`}
                >
                  <input
                    type="radio"
                    name="pacote"
                    checked={ativo}
                    onChange={() => setPacoteId(p.id)}
                  />
                  <span className="pacote-opcao-info">
                    <strong>{p.nome}</strong>
                    <div className="detalhe">
                      {p.creditos} créditos · {formatBRL(p.precoReais / p.creditos)}/crédito
                    </div>
                  </span>
                  <span className="pacote-opcao-preco">{formatBRL(p.precoReais)}</span>
                </label>
              )
            })}
          </div>
        </div>

        {erro && (
          <div className="form-erro espaco-base-sm" role="alert">
            {erro}
          </div>
        )}

        <button className="btn btn-primario btn-bloco" onClick={criar} disabled={salvando}>
          {salvando
            ? 'Criando...'
            : pacote
              ? `Criar empresa (${PLANOS[plano].nome}) + ${pacote.creditos} créditos`
              : `Criar empresa no plano ${PLANOS[plano].nome}`}
        </button>
      </div>
    </>
  )
}
