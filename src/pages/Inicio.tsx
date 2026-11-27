import { useNavigate } from 'react-router-dom'
import { Header } from '../components/Header'
import { Icone, type NomeIcone } from '../components/Icones'
import { useAuth } from '../aws/auth'

interface OpcaoMenu {
  icone: NomeIcone
  titulo: string
  sub: string
  rota: string
}

export function Inicio() {
  const navigate = useNavigate()
  const { ehAdminEmpresa } = useAuth()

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
