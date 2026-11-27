import { useAuth } from '../aws/auth'
import { authMode, trocarUsuarioDev } from '../aws/authProvider'
import { LogoMarca } from '../components/LogoMarca'

// Tela de login. Mostrada quando o usuário está deslogado. No modo dev
// (simulação) oferece atalhos de login. No modo real, "Entrar com Google".
// Quem loga e ainda não tem empresa é levado para criar a empresa (Opção C).
export function Login() {
  const { entrarComGoogle, reavaliar } = useAuth()
  const dev = authMode() === 'dev'

  async function entrarComoDev(emailDev: string) {
    trocarUsuarioDev(emailDev)
    await reavaliar()
  }

  return (
    <>
      <header className="app-header">
        <div className="header-esquerda">
          <LogoMarca size={30} className="header-logo" />
          <h1>Controle de Clientes</h1>
        </div>
      </header>
      <div className="container">
        <div className="card card-centralizado card-login">
          <div className="login-logo-wrap">
            <LogoMarca size={72} label="Logo Controle de Clientes" className="login-logo" />
          </div>
          <h2 className="titulo-card-login">Entrar</h2>
          <p className="detalhe">
            Use sua conta Google para acessar. Se ainda não tiver uma empresa, você poderá criar
            uma após entrar.
          </p>
          <button
            className="btn btn-primario btn-bloco espaco-topo-md"
            onClick={() => entrarComGoogle()}
          >
            Entrar com Google
          </button>

          {dev && (
            <div className="divisoria-topo">
              <div className="secao-titulo secao-titulo-topo">Modo simulação (dev)</div>
              <div className="menu-grid">
                <button
                  className="btn btn-secundario btn-bloco"
                  onClick={() => entrarComoDev('higovale@gmail.com')}
                >
                  Super-admin (backoffice)
                </button>
                <button
                  className="btn btn-secundario btn-bloco"
                  onClick={() => entrarComoDev('admin.empresa@gmail.com')}
                >
                  Admin da empresa (Loja do João)
                </button>
                <button
                  className="btn btn-secundario btn-bloco"
                  onClick={() => entrarComoDev('operador.exemplo@gmail.com')}
                >
                  Operador (Loja do João)
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
