import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { Header } from '../components/Header'
import { Icone, type NomeIcone } from '../components/Icones'
import { db } from '../db/db'
import { listarConsumosLocaisEmpresa, obterEmpresaAtiva } from '../db/repo'
import { obterEmpresaAtivaId } from '../db/tenant'
import { nuvemAtiva } from '../aws/adapters'
import { listarConsumos, listarRecargas } from '../aws/empresas'
import { formatBR } from '../domain/dates'
import { formatBRL } from '../domain/money'
import {
  montarExtratoCreditos,
  type ItemConsumoExtrato,
  type ItemRecargaExtrato,
  type MovimentoExtratoCredito,
} from '../domain/creditos'
import { avaliarStatusAssinatura, obterDefinicaoPlano } from '../domain/planos'

function iconeMovimento(m: MovimentoExtratoCredito): NomeIcone {
  if (m.tipo === 'assinatura') return 'sucesso'
  if (m.tipo === 'recarga') return 'credito'
  if (m.motivo === 'edicao_divida') return 'editar'
  if (m.motivo === 'lembrete_whatsapp') return 'whatsapp'
  return 'credito'
}

function formatarDataHora(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/**
 * Carteira de Créditos Extras e Plano da Empresa (US-03).
 * Exibe plano atual, saldo disponível para serviços extras e extrato detalhado
 * de recargas, renovações e consumos.
 */
export function ExtratoCreditos() {
  const empresa = useLiveQuery(() => obterEmpresaAtiva(), [])
  const consumosLocais = useLiveQuery(() => listarConsumosLocaisEmpresa(), [], [])
  const clientes = useLiveQuery(() => {
    const empId = obterEmpresaAtivaId()
    return empId ? db.clientes.where('empresaId').equals(empId).toArray() : []
  }, [], [])
  const parcelas = useLiveQuery(() => {
    const empId = obterEmpresaAtivaId()
    return empId ? db.parcelas.where('empresaId').equals(empId).toArray() : []
  }, [], [])
  const dividas = useLiveQuery(() => {
    const empId = obterEmpresaAtivaId()
    return empId ? db.dividas.where('empresaId').equals(empId).toArray() : []
  }, [], [])

  const [recargasRemotas, setRecargasRemotas] = useState<ItemRecargaExtrato[]>([])
  const [consumosRemotos, setConsumosRemotos] = useState<ItemConsumoExtrato[]>([])
  const [carregandoRemoto, setCarregandoRemoto] = useState(false)
  const [erroRemoto, setErroRemoto] = useState<string | null>(null)

  useEffect(() => {
    const empId = obterEmpresaAtivaId()
    if (!empId || !nuvemAtiva()) return
    let ativo = true
    setCarregandoRemoto(true)
    setErroRemoto(null)

    Promise.all([listarRecargas(empId), listarConsumos({ empresaId: empId })])
      .then(([recs, cons]) => {
        if (!ativo) return
        setRecargasRemotas(recs)
        setConsumosRemotos(cons)
      })
      .catch((e) => {
        if (!ativo) return
        setErroRemoto(
          e instanceof Error ? e.message : 'Exibindo apenas movimentações salvas no dispositivo.',
        )
      })
      .finally(() => {
        if (ativo) setCarregandoRemoto(false)
      })

    return () => {
      ativo = false
    }
  }, [])

  const extrato = useMemo(() => {
    // Mescla consumos remotos e locais pendentes sem duplicar por ID.
    const mapaConsumos = new Map<string, ItemConsumoExtrato>()
    for (const c of consumosRemotos) mapaConsumos.set(c.id, c)
    for (const c of consumosLocais) mapaConsumos.set(c.id, c)

    const nomesRef = new Map<string, string>()
    const clientesPorId = new Map(clientes.map((c) => [c.id, c.nomeCompleto]))
    for (const cli of clientes) nomesRef.set(cli.id, cli.nomeCompleto)
    for (const div of dividas) {
      const nomeCli = clientesPorId.get(div.clienteId)
      const desc = div.descricao || (div.recorrente ? 'Mensalidade' : 'Dívida')
      nomesRef.set(div.id, nomeCli ? `${nomeCli} — ${desc}` : desc)
    }
    for (const p of parcelas) {
      const nomeCli = clientesPorId.get(p.clienteId)
      nomesRef.set(p.id, nomeCli ? `${nomeCli} · Parcela #${p.numero}` : `Parcela #${p.numero}`)
    }

    return montarExtratoCreditos(recargasRemotas, Array.from(mapaConsumos.values()), nomesRef)
  }, [recargasRemotas, consumosRemotos, consumosLocais, clientes, dividas, parcelas])

  const planoDef = obterDefinicaoPlano(empresa)
  const statusAssinatura = avaliarStatusAssinatura(empresa)

  return (
    <>
      <Header titulo="Plano e Créditos Extras" mostrarVoltar />
      <div className="container">
        <div className="card">
          <div className="secao-titulo secao-titulo-topo">Resumo da conta</div>
          <div className="resumo-metricas">
            <div>
              <div className="detalhe">Plano atual</div>
              <strong className="resumo-metrica-valor">{planoDef.nome}</strong>
              <div className="detalhe">
                {statusAssinatura === 'suspensa'
                  ? 'Suspensa'
                  : statusAssinatura === 'carencia'
                    ? 'Em carência'
                    : 'Ativa'}
                {empresa?.assinaturaValidaAte
                  ? ` · até ${formatBR(empresa.assinaturaValidaAte)}`
                  : ''}
              </div>
            </div>
            <div>
              <div className="detalhe">Créditos extras</div>
              <strong className="resumo-metrica-valor texto-sucesso">
                {empresa?.saldoCreditos ?? 0}
              </strong>
              <div className="detalhe">Não expiram</div>
            </div>
            <div>
              <div className="detalhe">Total consumido</div>
              <strong className="resumo-metrica-valor">{extrato.totalCreditosConsumidos}</strong>
              <div className="detalhe">em serviços extras</div>
            </div>
          </div>
          <div className="prevstandalone espaco-topo-sm">
            Créditos extras (tokens) são utilizados em serviços opcionais (como lembretes via
            WhatsApp) e na alteração de dívidas já cadastradas (1 token por alteração). Cadastros
            iniciais, consultas e baixas continuam liberados mesmo com saldo 0.
          </div>
        </div>

        {erroRemoto && (
          <div className="card card-aviso card-aviso-info">
            <Icone nome="alerta" size={18} />
            <div>{erroRemoto}</div>
          </div>
        )}

        <div className="secao-titulo">Extrato de movimentações</div>

        {carregandoRemoto && extrato.movimentos.length === 0 && (
          <div className="vazio">Carregando extrato...</div>
        )}

        {!carregandoRemoto && extrato.movimentos.length === 0 && (
          <div className="vazio">Nenhuma movimentação registrada ainda.</div>
        )}

        {extrato.movimentos.map((m) => (
          <div key={m.id} className="lista-item lista-item-estatico">
            <div className="info">
              <div className="nome item-linha-icone">
                <Icone nome={iconeMovimento(m)} size={15} />
                <span>{m.titulo}</span>
              </div>
              <div className="detalhe">
                {formatarDataHora(m.criadoEm)}
                {m.subtitulo ? ` · ${m.subtitulo}` : ''}
              </div>
            </div>
            <div className="valor">
              {m.tipo === 'assinatura' ? (
                <span className="badge badge-recorrente">
                  {m.valorReais !== undefined ? formatBRL(m.valorReais) : 'Assinatura'}
                </span>
              ) : m.creditosDelta > 0 ? (
                <span className="texto-sucesso">+{m.creditosDelta} créd.</span>
              ) : (
                <span className="texto-erro">{m.creditosDelta} créd.</span>
              )}
              {m.tipo === 'recarga' && m.valorReais !== undefined && (
                <div className="detalhe">{formatBRL(m.valorReais)}</div>
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  )
}
