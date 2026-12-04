import { useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { Header } from '../components/Header'
import { Toast } from '../components/Toast'
import { ModalConfirmacao } from '../components/ModalConfirmacao'
import { Icone } from '../components/Icones'
import { linkTelefone, linkWhatsapp, linkSms } from '../domain/contato'
import { db } from '../db/db'
import {
  baixarDividaInteira,
  baixarParcela,
  listarDividasDoCliente,
  listarParcelasDaDivida,
  obterEmpresaAtiva,
} from '../db/repo'
import type { Cliente, Divida, Parcela } from '../db/types'
import { formatBRL } from '../domain/money'
import { formatBR, todayISO } from '../domain/dates'
import { parcelaVencida, totalEmAberto } from '../domain/parcelas'
import { mascararTelefone, mascararDocumento } from '../domain/mascaras'
import {
  formatarSeloLembreteEnviado,
  jaEnviouLembreteHoje,
  montarMensagemLembreteCobranca,
} from '../domain/lembreteWhatsapp'
import { enviarLembreteWhatsappParcela } from '../services/lembreteWhatsapp'

export function PaginaCliente() {
  const { clienteId } = useParams<{ clienteId: string }>()
  const navigate = useNavigate()
  const location = useLocation()
  const toastInicial = (location.state as { toast?: string } | null)?.toast ?? null
  const [toast, setToast] = useState<string | null>(toastInicial)
  // Link para o qual redirecionar após a confirmação de saída do app.
  const [linkPendente, setLinkPendente] = useState<string | null>(null)

  const cliente = useLiveQuery(
    () => (clienteId ? db.clientes.get(clienteId) : undefined),
    [clienteId],
  )
  const dividas = useLiveQuery(
    () => (clienteId ? listarDividasDoCliente(clienteId) : []),
    [clienteId],
  )

  if (clienteId && cliente === null) {
    // get() resolve para undefined quando não existe; tratamos abaixo.
  }

  if (cliente === undefined || dividas === undefined) {
    return (
      <>
        <Header titulo="Cliente" mostrarVoltar />
        <div className="container">
          <div className="vazio">Carregando...</div>
        </div>
      </>
    )
  }

  if (!cliente) {
    return (
      <>
        <Header titulo="Cliente" mostrarVoltar />
        <div className="container">
          <div className="vazio">Cliente não encontrado.</div>
        </div>
      </>
    )
  }

  return (
    <>
      <Header titulo="Cliente" mostrarVoltar />
      <div className="container">
        {/* Dados cadastrais */}
        <div className="card">
          <div className="card-cabecalho">
            <div className="nome-destaque card-cabecalho-principal">{cliente.nomeCompleto}</div>
            <div className="acoes-cabecalho-cliente">
              <button
                type="button"
                className="btn btn-secundario btn-compacto"
                onClick={() => navigate(`/relatorios?aba=extrato&clienteId=${cliente.id}`)}
              >
                <Icone nome="relatorio" size={16} />
                Extrato / PDF
              </button>
              <button
                type="button"
                className="btn btn-secundario btn-compacto"
                onClick={() => navigate(`/clientes/${cliente.id}/editar`)}
              >
                <Icone nome="editar" size={16} />
                Editar
              </button>
            </div>
          </div>
          <div className="detalhe-linha espaco-topo-sm">
            <Icone nome="telefone" size={15} />
            <span>{mascararTelefone(cliente.telefone)}</span>
          </div>
          {/* Ações de contato — só aparecem no celular (mobile-only). */}
          <div className="acoes-telefone mobile-only">
            <button
              className="btn-icone btn-icone-ligar"
              aria-label="Ligar"
              title="Ligar"
              onClick={() => setLinkPendente(linkTelefone(cliente.telefone))}
            >
              <Icone nome="telefone" size={20} />
            </button>
            <button
              className="btn-icone btn-icone-whatsapp"
              aria-label="WhatsApp"
              title="WhatsApp"
              onClick={() => setLinkPendente(linkWhatsapp(cliente.telefone))}
            >
              <Icone nome="whatsapp" size={20} />
            </button>
            <button
              className="btn-icone btn-icone-sms"
              aria-label="SMS"
              title="SMS"
              onClick={() => setLinkPendente(linkSms(cliente.telefone))}
            >
              <Icone nome="mensagem" size={20} />
            </button>
          </div>
          {cliente.documento && (
            <div className="detalhe-linha">
              <Icone nome="documento" size={15} />
              <span>{mascararDocumento(cliente.documento)}</span>
            </div>
          )}
          {cliente.email && (
            <div className="detalhe-linha">
              <Icone nome="mensagem" size={15} />
              <span>{cliente.email}</span>
            </div>
          )}
          {cliente.endereco && (
            <div className="detalhe-linha">
              <Icone nome="endereco" size={15} />
              <span>{cliente.endereco}</span>
            </div>
          )}
        </div>

        <button
          className="btn btn-primario btn-bloco"
          onClick={() => navigate(`/clientes/${cliente.id}/dividas/nova`)}
        >
          <Icone nome="adicionar" size={18} />
          Cadastrar nova dívida
        </button>

        <div className="secao-titulo">Dívidas</div>
        {dividas.length === 0 && <div className="vazio">Nenhuma dívida cadastrada.</div>}

        {dividas
          .slice()
          .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))
          .map((divida) => (
            <CardDivida
              key={divida.id}
              cliente={cliente}
              divida={divida}
              onToast={(m) => setToast(m)}
            />
          ))}
      </div>
      {toast && <Toast mensagem={toast} onFechar={() => setToast(null)} />}
      {linkPendente && (
        <ModalConfirmacao
          mensagem="Você está saindo do aplicativo e será redirecionado para aplicativos de terceiros no seu smartphone."
          onCancelar={() => setLinkPendente(null)}
          onConfirmar={() => {
            const destino = linkPendente
            setLinkPendente(null)
            window.location.href = destino
          }}
        />
      )}
    </>
  )
}

function CardDivida({
  cliente,
  divida,
  onToast,
}: {
  cliente: Cliente
  divida: Divida
  onToast: (m: string) => void
}) {
  const navigate = useNavigate()
  const parcelas = useLiveQuery(() => listarParcelasDaDivida(divida.id), [divida.id])
  const empresa = useLiveQuery(() => obterEmpresaAtiva(), [])
  const [confirmandoBaixaTotal, setConfirmandoBaixaTotal] = useState(false)
  const [baixandoTudo, setBaixandoTudo] = useState(false)
  const [parcelaLembrete, setParcelaLembrete] = useState<Parcela | null>(null)
  const [enviandoLembrete, setEnviandoLembrete] = useState(false)
  const [erroLembrete, setErroLembrete] = useState<string | null>(null)

  if (parcelas === undefined) return null

  const emAberto = totalEmAberto(parcelas)
  const quitada = divida.status === 'quitada'
  const recorrente = Boolean(divida.recorrente)
  const hoje = todayISO()

  async function darBaixaParcela(p: Parcela) {
    const proxima = await baixarParcela(p.id)
    if (proxima) {
      onToast(
        `Mensalidade #${p.numero} baixada. Próxima gerada para ${formatBR(proxima.vencimento)}.`,
      )
    } else {
      onToast(`Parcela #${p.numero} baixada.`)
    }
  }

  async function confirmarEnvioLembrete() {
    if (!parcelaLembrete) return
    setEnviandoLembrete(true)
    setErroLembrete(null)
    try {
      const res = await enviarLembreteWhatsappParcela({
        cliente,
        divida,
        parcela: parcelaLembrete,
      })
      setParcelaLembrete(null)
      if (res.linkWhatsapp) {
        window.open(res.linkWhatsapp, '_blank', 'noopener,noreferrer')
        onToast('Lembrete registrado (1 crédito) e aberto no WhatsApp.')
      } else {
        onToast('Lembrete enviado via WhatsApp (1 crédito consumido).')
      }
    } catch (e) {
      setParcelaLembrete(null)
      const msg = e instanceof Error ? e.message : 'Não foi possível enviar o lembrete.'
      setErroLembrete(msg)
      onToast(msg)
    } finally {
      setEnviandoLembrete(false)
    }
  }

  async function confirmarBaixaTudo() {
    setBaixandoTudo(true)
    try {
      await baixarDividaInteira(divida.id)
      setConfirmandoBaixaTotal(false)
      onToast(recorrente ? 'Recorrência encerrada e quitada.' : 'Dívida quitada.')
    } finally {
      setBaixandoTudo(false)
    }
  }

  return (
    <div className="card">
      <div className="card-cabecalho-central">
        <div className="card-cabecalho-principal">
          <div className="divida-titulo-linha">
            <strong>{divida.descricao || (recorrente ? 'Mensalidade' : 'Dívida')}</strong>
            {recorrente && (
              <span className="badge badge-recorrente">
                Recorrente · dia {divida.diaVencimento}
              </span>
            )}
          </div>
          <div className="detalhe">
            {recorrente
              ? `${formatBRL(divida.valorTotal)} / mês`
              : `Total ${formatBRL(divida.valorTotal)} · ${divida.numeroParcelas}x`}
          </div>
        </div>
        {quitada ? (
          <span className="badge badge-quitada">Quitada</span>
        ) : (
          <div className="valor">
            Em aberto
            <br />
            <strong>{formatBRL(emAberto)}</strong>
          </div>
        )}
      </div>

      {!quitada && (
        <button
          className="btn btn-secundario btn-compacto espaco-topo-sm"
          onClick={() =>
            navigate(`/clientes/${divida.clienteId}/dividas/${divida.id}/editar`)
          }
        >
          <Icone nome="editar" size={16} />
          Editar dívida
        </button>
      )}

      {erroLembrete && (
        <div className="form-erro espaco-topo-sm" role="alert">
          {erroLembrete}
        </div>
      )}

      <div className="espaco-topo-sm">
        {parcelas.map((p) => {
          const vencida = parcelaVencida(p, hoje)
          const venceHoje = p.status === 'aberta' && p.vencimento === hoje
          const enviadoHoje = jaEnviouLembreteHoje(p.ultimoLembreteEm, hoje)
          return (
            <div key={p.id} className="parcela-linha">
              <span className="p-num">#{p.numero}</span>
              <span className="p-info">
                <div>{formatBRL(p.valor)}</div>
                <span className="p-venc">
                  {p.status === 'paga' ? (
                    <span className="badge badge-quitada">Paga</span>
                  ) : vencida ? (
                    <span className="badge badge-vencida">Vencida {formatBR(p.vencimento)}</span>
                  ) : venceHoje ? (
                    <span className="badge badge-vencer">Vence hoje</span>
                  ) : (
                    <>Vence {formatBR(p.vencimento)}</>
                  )}
                </span>
                {p.ultimoLembreteEm && (
                  <div className="lembrete-enviado-tag">
                    {formatarSeloLembreteEnviado(p.ultimoLembreteEm)}
                  </div>
                )}
              </span>
              {p.status === 'aberta' && (
                <div className="parcela-acoes">
                  <button
                    type="button"
                    className="btn btn-secundario btn-compacto"
                    aria-label={`Enviar lembrete WhatsApp da parcela #${p.numero}`}
                    title={
                      enviadoHoje
                        ? 'Lembrete já enviado hoje'
                        : 'Enviar lembrete via WhatsApp (1 crédito)'
                    }
                    disabled={enviadoHoje}
                    onClick={() => {
                      setErroLembrete(null)
                      setParcelaLembrete(p)
                    }}
                  >
                    <Icone nome="whatsapp" size={15} />
                    Cobrar
                  </button>
                  <button className="btn btn-sucesso btn-compacto" onClick={() => darBaixaParcela(p)}>
                    Baixar
                  </button>
                </div>
              )}
            </div>
          )
        })}
      </div>

      {!quitada && emAberto > 0 && (
        <button
          className="btn btn-secundario btn-bloco espaco-topo-sm"
          onClick={() => setConfirmandoBaixaTotal(true)}
        >
          {recorrente ? 'Encerrar recorrência e quitar' : 'Baixar dívida inteira'}
        </button>
      )}

      {confirmandoBaixaTotal && (
        <ModalConfirmacao
          titulo={recorrente ? 'Encerrar mensalidade recorrente' : 'Baixar dívida inteira'}
          mensagem={
            recorrente
              ? 'Dar baixa na mensalidade em aberto e encerrar esta recorrência? Nenhuma nova mensalidade será gerada.'
              : 'Dar baixa em todas as parcelas abertas desta dívida? A dívida será marcada como quitada.'
          }
          textoConfirmar={recorrente ? 'Encerrar recorrência' : 'Quitar dívida'}
          variante="sucesso"
          carregando={baixandoTudo}
          onCancelar={() => setConfirmandoBaixaTotal(false)}
          onConfirmar={() => void confirmarBaixaTudo()}
        />
      )}

      {parcelaLembrete && (
        <ModalConfirmacao
          titulo="Enviar lembrete WhatsApp"
          mensagem={`Mensagem: "${montarMensagemLembreteCobranca({
            nomeCliente: cliente.nomeCompleto,
            nomeEmpresa: empresa?.nome ?? 'Sua empresa',
            valor: parcelaLembrete.valor,
            vencimentoISO: parcelaLembrete.vencimento,
            numeroParcela: parcelaLembrete.numero,
            descricaoDivida: divida.descricao,
            recorrente,
            hojeISO: hoje,
          })}" — Consome 1 crédito extra somente após confirmação.`}
          textoConfirmar="Enviar (1 crédito)"
          variante="sucesso"
          carregando={enviandoLembrete}
          onCancelar={() => setParcelaLembrete(null)}
          onConfirmar={() => void confirmarEnvioLembrete()}
        />
      )}
    </div>
  )
}
