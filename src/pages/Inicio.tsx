import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Header } from '../components/Header'
import { Icone, type NomeIcone } from '../components/Icones'
import { useAuth } from '../aws/auth'
import { listarVencimentosHoje } from '../db/repo'
import { obterEmpresaAtivaId } from '../db/tenant'
import { formatBRL } from '../domain/money'
import { somarVencimentosDoDia } from '../domain/notificacoes'
import {
  obterStatusPermissaoNotificacao,
  solicitarPermissaoNotificacao,
  verificarENotificarVencimentosHoje,
} from '../services/notificacoes'

interface OpcaoMenu {
  icone: NomeIcone
  titulo: string
  sub: string
  rota: string
}

export function Inicio() {
  const navigate = useNavigate()
  const { ehAdminEmpresa } = useAuth()
  const vencimentosHoje = useLiveQuery(() => listarVencimentosHoje(), [], [])
  const [permissao, setPermissao] = useState(() => obterStatusPermissaoNotificacao())
  const [solicitando, setSolicitando] = useState(false)

  const totalHoje = somarVencimentosDoDia(vencimentosHoje)

  async function ativarAlertas() {
    setSolicitando(true)
    try {
      const resultado = await solicitarPermissaoNotificacao()
      setPermissao(resultado)
      if (resultado === 'granted') {
        const empresaId = obterEmpresaAtivaId()
        if (empresaId && vencimentosHoje.length > 0) {
          await verificarENotificarVencimentosHoje(empresaId, vencimentosHoje)
        }
      }
    } finally {
      setSolicitando(false)
    }
  }

  const opcoes: OpcaoMenu[] = [
    {
      icone: 'adicionar',
      titulo: 'Cadastrar novo cliente',
      sub: 'Adicionar cliente e vincular dívida',
      rota: '/clientes/novo',
    },
    {
      icone: 'planilha',
      titulo: 'Cadastro em lote',
      sub: 'Importar clientes e dívidas via planilha',
      rota: '/clientes/lote',
    },
    {
      icone: 'buscar',
      titulo: 'Buscar cliente',
      sub: 'Por nome ou documento',
      rota: '/buscar',
    },
    {
      icone: 'lista',
      titulo: 'Ver lista de clientes',
      sub: 'Dívidas vencidas e a vencer',
      rota: '/clientes',
    },
    {
      icone: 'relatorio',
      titulo: 'Relatórios',
      sub: 'Inadimplência, previsão, caixa e extratos',
      rota: '/relatorios',
    },
    // Usuários da empresa: só para o admin da empresa.
    ...(ehAdminEmpresa
      ? [
          {
            icone: 'usuarios' as const,
            titulo: 'Usuários da empresa',
            sub: 'Autorizar e remover acessos',
            rota: '/empresa/usuarios',
          },
        ]
      : []),
  ]

  return (
    <>
      <Header titulo="Controle de Clientes" />
      <div className="container">
        {vencimentosHoje.length > 0 && (
          <div className="card card-aviso card-aviso-vencimento" role="status">
            <Icone nome="sino" size={20} />
            <div className="vencimento-banner-corpo">
              <div className="vencimento-banner-titulo">
                {vencimentosHoje.length === 1
                  ? `1 dívida vence hoje (${formatBRL(totalHoje)})`
                  : `${vencimentosHoje.length} dívidas vencem hoje (${formatBRL(totalHoje)})`}
              </div>
              <div className="vencimento-banner-lista">
                {vencimentosHoje.slice(0, 3).map((item) => (
                  <button
                    key={item.parcelaId}
                    type="button"
                    className="vencimento-banner-item"
                    onClick={() => navigate(`/clientes/${item.clienteId}`)}
                  >
                    <span>{item.clienteNome}</span>
                    <strong>{formatBRL(item.valor)}</strong>
                  </button>
                ))}
              </div>
              <div className="vencimento-banner-acoes">
                {vencimentosHoje.length > 3 && (
                  <button
                    type="button"
                    className="btn btn-secundario btn-compacto"
                    onClick={() => navigate('/clientes')}
                  >
                    Ver todas ({vencimentosHoje.length})
                  </button>
                )}
                {permissao === 'default' && (
                  <button
                    type="button"
                    className="btn btn-primario btn-compacto"
                    onClick={() => void ativarAlertas()}
                    disabled={solicitando}
                  >
                    {solicitando ? 'Solicitando...' : 'Ativar alertas no dispositivo'}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="menu-grid">
          {opcoes.map((o) => (
            <div
              key={o.rota}
              className="menu-card"
              role="button"
              tabIndex={0}
              onClick={() => navigate(o.rota)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  navigate(o.rota)
                }
              }}
            >
              <div className="icone">
                <Icone nome={o.icone} size={22} />
              </div>
              <div>
                <div className="titulo">{o.titulo}</div>
                <div className="sub">{o.sub}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  )
}
