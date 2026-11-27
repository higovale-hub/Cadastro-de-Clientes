import { useEffect, useState, useCallback } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Header } from '../components/Header'
import { Toast } from '../components/Toast'
import { ModalRecarga } from '../components/ModalRecarga'
import { Icone } from '../components/Icones'
import { useAuth } from '../aws/auth'
import {
  listarEmpresasComResumo,
  recarregarCreditos,
  PRECO_REFERENCIA_POR_CREDITO,
  type EmpresaResumo,
} from '../aws/empresas'
import { formatBRL } from '../domain/money'

// Painel do super-admin: lista empresas com usuários, clientes e saldo,
// permite recarregar créditos e (exclusivamente para o e-mail mestre)
// entrar diretamente no painel da empresa.
export function Backoffice() {
  const { ehSuperAdmin, situacao, entrarNoPainelEmpresa } = useAuth()
  const navigate = useNavigate()
  const [itens, setItens] = useState<EmpresaResumo[]>([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [empresaParaRecarregar, setEmpresaParaRecarregar] = useState<{
    id: string
    nome: string
  } | null>(null)
  const [recarregando, setRecarregando] = useState(false)
  const [abrindoEmpresaId, setAbrindoEmpresaId] = useState<string | null>(null)

  const carregar = useCallback(async () => {
    setCarregando(true)
    setErro(null)
    try {
      setItens(await listarEmpresasComResumo())
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao carregar.')
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    if (ehSuperAdmin) void carregar()
  }, [ehSuperAdmin, carregar])

  if (situacao !== 'super_admin') {
    return <Navigate to="/" replace />
  }

  async function confirmarRecarga(creditos: number) {
    if (!empresaParaRecarregar) return
    setRecarregando(true)
    setErro(null)
    try {
      await recarregarCreditos({
        empresaId: empresaParaRecarregar.id,
        creditos,
        valorReais: creditos * PRECO_REFERENCIA_POR_CREDITO,
      })
      const nome = empresaParaRecarregar.nome
      setEmpresaParaRecarregar(null)
      setToast(`${creditos} créditos adicionados a ${nome}.`)
      await carregar()
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao recarregar.')
    } finally {
      setRecarregando(false)
    }
  }

  async function abrirPainelEmpresa(id: string, nome: string) {
    setErro(null)
    setAbrindoEmpresaId(id)
    try {
      await entrarNoPainelEmpresa(id, nome)
      navigate('/', { replace: true })
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao abrir painel da empresa.')
    } finally {
      setAbrindoEmpresaId(null)
    }
  }

  const totalEmpresas = itens.length
  const totalClientes = itens.reduce((s, i) => s + i.qtdClientes, 0)
  const totalSaldo = itens.reduce((s, i) => s + i.empresa.saldoCreditos, 0)

  return (
    <>
      <Header titulo="Backoffice" />
      <div className="container">
        <div className="card">
          <div className="resumo-metricas">
            <div>
              <div className="detalhe">Empresas</div>
              <strong className="resumo-metrica-valor">{totalEmpresas}</strong>
            </div>
            <div>
              <div className="detalhe">Clientes (total)</div>
              <strong className="resumo-metrica-valor">{totalClientes}</strong>
            </div>
            <div>
              <div className="detalhe">Saldo (total)</div>
              <strong className="resumo-metrica-valor">{totalSaldo} créditos</strong>
            </div>
          </div>
          <div className="botoes espaco-topo-md">
            <button
              className="btn btn-primario btn-bloco"
              onClick={() => navigate('/backoffice/empresas/nova')}
            >
              <Icone nome="adicionar" size={18} />
              Criar empresa
            </button>
            <button
              className="btn btn-secundario btn-bloco"
              onClick={() => navigate('/backoffice/relatorio')}
            >
              <Icone nome="relatorio" size={18} />
              Relatório (CSV)
            </button>
          </div>
        </div>

        <div className="secao-titulo">Empresas</div>

        {erro && (
          <div className="form-erro espaco-base-sm" role="alert">
            {erro}
          </div>
        )}
        {carregando && <div className="vazio">Carregando...</div>}
        {!carregando && itens.length === 0 && (
          <div className="vazio">Nenhuma empresa cadastrada ainda.</div>
        )}

        {itens.map((item) => {
          const abrindoEsta = abrindoEmpresaId === item.empresa.id
          return (
            <div key={item.empresa.id} className="card">
              <div className="card-cabecalho">
                <div className="card-cabecalho-principal">
                  <strong>{item.empresa.nome}</strong>
                  {item.empresa.documento && (
                    <div className="detalhe">{item.empresa.documento}</div>
                  )}
                  <div className="detalhe-linha">
                    <span className="item-linha-icone">
                      <Icone nome="usuarios" size={14} />
                      {item.qtdUsuarios} usuário(s)
                    </span>
                    <span>·</span>
                    <span className="item-linha-icone">
                      <Icone nome="usuario" size={14} />
                      {item.qtdClientes} cliente(s)
                    </span>
                  </div>
                </div>
                <div className="valor">
                  Saldo
                  <br />
                  <strong>{item.empresa.saldoCreditos}</strong>
                  <div className="detalhe">
                    ≈ {formatBRL(item.empresa.saldoCreditos * PRECO_REFERENCIA_POR_CREDITO)}
                  </div>
                </div>
              </div>
              <div className="botoes espaco-topo-sm">
                {ehSuperAdmin && (
                  <button
                    className="btn btn-primario btn-bloco"
                    disabled={abrindoEmpresaId !== null}
                    onClick={() => void abrirPainelEmpresa(item.empresa.id, item.empresa.nome)}
                  >
                    <Icone nome="entrar" size={18} />
                    {abrindoEsta ? 'Abrindo...' : 'Acessar painel'}
                  </button>
                )}
                <button
                  className="btn btn-sucesso btn-bloco"
                  disabled={abrindoEmpresaId !== null}
                  onClick={() =>
                    setEmpresaParaRecarregar({ id: item.empresa.id, nome: item.empresa.nome })
                  }
                >
                  <Icone nome="adicionar" size={18} />
                  Recarregar créditos
                </button>
              </div>
            </div>
          )
        })}
      </div>
      {toast && <Toast mensagem={toast} onFechar={() => setToast(null)} />}
      {empresaParaRecarregar && (
        <ModalRecarga
          nomeEmpresa={empresaParaRecarregar.nome}
          precoPorCredito={PRECO_REFERENCIA_POR_CREDITO}
          carregando={recarregando}
          onCancelar={() => setEmpresaParaRecarregar(null)}
          onConfirmar={(creditos) => void confirmarRecarga(creditos)}
        />
      )}
    </>
  )
}
