import { useId, useMemo, useState, type ReactNode } from 'react'
import { formatarNumeroMoedaInput, mascararMoedaBRL } from '../domain/mascaras'
import { formatBRL } from '../domain/money'
import { formatBR, parseISODate, todayISO } from '../domain/dates'
import {
  gerarParcelas,
  gerarParcelasAbertasEditadas,
  gerarProximaParcelaRecorrente,
} from '../domain/parcelas'
import {
  validarCamposDivida,
  type ErrosDivida,
  type ModoFormularioDivida,
} from '../domain/validacoesDivida'

export interface DadosFormularioDivida {
  descricao: string
  valor: number
  numeroParcelas: number
  diaVencimento: number
  primeiraData: string
  recorrente: boolean
}

export interface ValoresIniciaisDivida {
  descricao?: string
  valor?: number
  numeroParcelas?: number
  diaVencimento?: number
  primeiraData?: string
  recorrente?: boolean
}

export interface FormularioDividaProps {
  /** Define regras de validação e rótulos ("criacao" ou "edicao"). */
  modo: ModoFormularioDivida
  /** Valores iniciais para pré-preenchimento (usado na edição). */
  inicial?: ValoresIniciaisDivida
  /** Número inicial das parcelas geradas na prévia. Padrão: 1. */
  numeroInicialParcela?: number
  /** Texto do botão principal de envio. */
  textoBotao: string
  /** Texto de um botão secundário opcional à esquerda (ex.: "Pular"). */
  textoBotaoSecundario?: string
  /** Ação do botão secundário opcional. */
  onBotaoSecundario?: () => void
  /** Bloco opcional exibido entre o card do formulário e a prévia (ex.: parcelas já pagas). */
  conteudoAntesPrevia?: ReactNode
  /** Bloqueia ações durante o salvamento. */
  salvando?: boolean
  /** Callback chamado com os dados validados e convertidos para número. */
  onSubmit: (dados: DadosFormularioDivida) => Promise<void> | void
}

type CampoValidavel = keyof ErrosDivida

// Formulário compartilhado entre criação e edição de dívida.
// Aplica máscara monetária BRL, valida campos com feedback explícito e exibe
// prévia em tempo real das parcelas geradas.
export function FormularioDivida({
  modo,
  inicial,
  numeroInicialParcela = 1,
  textoBotao,
  textoBotaoSecundario,
  onBotaoSecundario,
  conteudoAntesPrevia,
  salvando = false,
  onSubmit,
}: FormularioDividaProps) {
  const ids = {
    descricao: useId(),
    recorrente: useId(),
    valor: useId(),
    parcelas: useId(),
    dia: useId(),
    data: useId(),
  }

  const [descricao, setDescricao] = useState(inicial?.descricao ?? '')
  const [recorrente, setRecorrente] = useState(Boolean(inicial?.recorrente))
  const [valorTexto, setValorTexto] = useState(() =>
    inicial?.valor !== undefined ? formatarNumeroMoedaInput(inicial.valor) : '',
  )
  const [numeroParcelasTexto, setNumeroParcelasTexto] = useState(() =>
    inicial?.numeroParcelas !== undefined ? String(inicial.numeroParcelas) : '1',
  )
  const [primeiraData, setPrimeiraData] = useState(() => inicial?.primeiraData ?? todayISO())
  const [diaVencimentoTexto, setDiaVencimentoTexto] = useState(() =>
    inicial?.diaVencimento !== undefined
      ? String(inicial.diaVencimento)
      : String(parseISODate(todayISO()).day),
  )
  const [erros, setErros] = useState<ErrosDivida>({})

  const validacaoAtual = useMemo(
    () =>
      validarCamposDivida({
        valorTexto,
        numeroParcelasTexto,
        diaVencimentoTexto,
        primeiraData,
        modo,
        recorrente,
      }),
    [valorTexto, numeroParcelasTexto, diaVencimentoTexto, primeiraData, modo, recorrente],
  )

  // Prévia das parcelas recalculada conforme os campos ficam válidos.
  const previa = useMemo(() => {
    if (!validacaoAtual.valido || !validacaoAtual.dados) return []
    const { valor, numeroParcelas, diaVencimento, primeiraData: data } = validacaoAtual.dados
    if (numeroParcelas < 1 || valor <= 0) return []

    if (modo === 'edicao') {
      return gerarParcelasAbertasEditadas({
        novoValorAberto: valor,
        numeroParcelasAbertas: numeroParcelas,
        diaVencimento,
        primeiraData: data,
        numeroInicial: numeroInicialParcela,
      })
    }

    return gerarParcelas({
      valorTotal: valor,
      numeroParcelas,
      diaVencimento,
      primeiraData: data,
    })
  }, [validacaoAtual, modo, numeroInicialParcela])

  const proximaRecorrente = useMemo(() => {
    if (!recorrente || previa.length === 0 || !validacaoAtual.dados) return null
    const primeira = previa[0]
    return gerarProximaParcelaRecorrente({
      valorMensalidade: validacaoAtual.dados.valor,
      diaVencimento: validacaoAtual.dados.diaVencimento,
      vencimentoAnterior: primeira.vencimento,
      numeroAnterior: primeira.numero,
    })
  }, [recorrente, previa, validacaoAtual])

  function alternarRecorrente(marcado: boolean) {
    setRecorrente(marcado)
    if (marcado) {
      limparErro('numeroParcelas')
      if (/^\d{4}-\d{2}-\d{2}$/.test(primeiraData)) {
        setDiaVencimentoTexto(String(parseISODate(primeiraData).day))
        limparErro('diaVencimento')
      }
    }
  }

  function alterarPrimeiraData(novaData: string) {
    setPrimeiraData(novaData)
    limparErro('primeiraData')
    if (recorrente && /^\d{4}-\d{2}-\d{2}$/.test(novaData)) {
      setDiaVencimentoTexto(String(parseISODate(novaData).day))
      limparErro('diaVencimento')
    }
  }

  function validarCampoNoBlur(campo: CampoValidavel) {
    setErros((prev) => ({
      ...prev,
      [campo]: validacaoAtual.erros[campo],
    }))
  }

  function limparErro(campo: CampoValidavel) {
    if (erros[campo]) {
      setErros((prev) => ({ ...prev, [campo]: undefined }))
    }
  }

  async function confirmar() {
    if (!validacaoAtual.valido || !validacaoAtual.dados) {
      setErros(validacaoAtual.erros)
      return
    }
    setErros({})
    await onSubmit({
      descricao,
      ...validacaoAtual.dados,
    })
  }

  const ehEdicao = modo === 'edicao'

  return (
    <>
      <div className="card">
        <div className="form-group">
          <label htmlFor={ids.descricao}>Descrição (opcional)</label>
          <input
            id={ids.descricao}
            value={descricao}
            onChange={(e) => setDescricao(e.target.value)}
            placeholder={recorrente ? 'Ex.: Mensalidade do plano' : 'Ex.: Compra na loja'}
          />
        </div>

        <div className="form-group">
          <label
            htmlFor={ids.recorrente}
            className={`checkbox-card${recorrente ? ' checkbox-card-ativo' : ''}`}
          >
            <input
              id={ids.recorrente}
              type="checkbox"
              checked={recorrente}
              onChange={(e) => alternarRecorrente(e.target.checked)}
            />
            <span className="checkbox-card-info">
              <span className="checkbox-card-titulo">Mensalidade recorrente</span>
              <span className="checkbox-card-desc">
                Cobra todo mês na data de vencimento escolhida até encerrar a dívida.
              </span>
            </span>
          </label>
        </div>

        <div className="form-group">
          <label htmlFor={ids.valor}>
            {recorrente
              ? 'Valor da mensalidade (R$)'
              : ehEdicao
                ? 'Novo valor em aberto (R$)'
                : 'Valor total (R$)'}
            {(recorrente || !ehEdicao) && <span className="obrigatorio"> *</span>}
          </label>
          <input
            id={ids.valor}
            value={valorTexto}
            onChange={(e) => {
              setValorTexto(mascararMoedaBRL(e.target.value))
              limparErro('valor')
            }}
            onBlur={() => validarCampoNoBlur('valor')}
            placeholder="Ex.: 100,00"
            inputMode="numeric"
            aria-invalid={Boolean(erros.valor)}
          />
          {erros.valor && (
            <div className="form-erro" role="alert">
              {erros.valor}
            </div>
          )}
          {ehEdicao && !recorrente && (
            <div className="prevstandalone">
              Valor somado das parcelas em aberto. Deixe o nº de parcelas como 0 para quitar o
              restante sem gerar novas parcelas.
            </div>
          )}
          {ehEdicao && recorrente && (
            <div className="prevstandalone">
              Valor cobrado em cada mensalidade a partir da próxima cobrança em aberto.
            </div>
          )}
        </div>

        <div className="linha">
          <div className="form-group">
            <label htmlFor={ids.parcelas}>
              {ehEdicao ? 'Nº de parcelas em aberto' : 'Nº de parcelas'}
              {!ehEdicao && !recorrente && <span className="obrigatorio"> *</span>}
            </label>
            <input
              id={ids.parcelas}
              value={recorrente ? '' : numeroParcelasTexto}
              disabled={recorrente}
              onChange={(e) => {
                setNumeroParcelasTexto(e.target.value)
                limparErro('numeroParcelas')
              }}
              onBlur={() => validarCampoNoBlur('numeroParcelas')}
              inputMode="numeric"
              placeholder={recorrente ? 'Recorrente' : ehEdicao ? 'Ex.: 4' : 'Ex.: 10'}
              aria-invalid={Boolean(erros.numeroParcelas)}
            />
            {erros.numeroParcelas && (
              <div className="form-erro" role="alert">
                {erros.numeroParcelas}
              </div>
            )}
          </div>

          <div className="form-group">
            <label htmlFor={ids.dia}>
              Dia de vencimento <span className="obrigatorio">*</span>
            </label>
            <input
              id={ids.dia}
              value={diaVencimentoTexto}
              onChange={(e) => {
                setDiaVencimentoTexto(e.target.value)
                limparErro('diaVencimento')
              }}
              onBlur={() => validarCampoNoBlur('diaVencimento')}
              inputMode="numeric"
              placeholder="Ex.: 8"
              aria-invalid={Boolean(erros.diaVencimento)}
            />
            {erros.diaVencimento && (
              <div className="form-erro" role="alert">
                {erros.diaVencimento}
              </div>
            )}
          </div>
        </div>

        <div className="form-group form-group-compacto">
          <label htmlFor={ids.data}>
            {recorrente
              ? 'Data de vencimento'
              : ehEdicao
                ? 'Data da próxima parcela'
                : 'Data do 1º pagamento'}{' '}
            <span className="obrigatorio">*</span>
          </label>
          <input
            id={ids.data}
            type="date"
            value={primeiraData}
            onChange={(e) => alterarPrimeiraData(e.target.value)}
            onBlur={() => validarCampoNoBlur('primeiraData')}
            aria-invalid={Boolean(erros.primeiraData)}
          />
          {erros.primeiraData && (
            <div className="form-erro" role="alert">
              {erros.primeiraData}
            </div>
          )}
          {recorrente ? (
            <div className="prevstandalone">
              A mensalidade vencerá todo dia {diaVencimentoTexto || '—'} de cada mês. Se o dia não
              existir no mês, usa-se o último dia.
            </div>
          ) : (
            !ehEdicao && (
              <div className="prevstandalone">
                As demais parcelas vencem todo dia {diaVencimentoTexto || '—'} dos meses seguintes.
                Se o dia não existir no mês, usa-se o último dia.
              </div>
            )
          )}
        </div>
      </div>

      {conteudoAntesPrevia}

      {previa.length > 0 && (
        <div className="card">
          <div className="secao-titulo secao-titulo-topo">
            {recorrente
              ? 'Prévia da mensalidade recorrente'
              : ehEdicao
                ? `Novas parcelas em aberto (${previa.length})`
                : `Prévia das parcelas (${previa.length})`}
          </div>
          {previa.map((p) => (
            <div key={p.numero} className="parcela-linha">
              <span className="p-num">#{p.numero}</span>
              <span className="p-info">
                <span className="p-venc">Vence em {formatBR(p.vencimento)}</span>
              </span>
              <strong>{formatBRL(p.valor)}</strong>
            </div>
          ))}
          {proximaRecorrente && (
            <div className="prevstandalone">
              Próxima cobrança automática após a baixa:{' '}
              <strong>{formatBR(proximaRecorrente.vencimento)}</strong> (repete mensalmente).
            </div>
          )}
        </div>
      )}

      {textoBotaoSecundario && onBotaoSecundario ? (
        <div className="botoes">
          <button
            type="button"
            className="btn btn-secundario"
            onClick={onBotaoSecundario}
            disabled={salvando}
          >
            {textoBotaoSecundario}
          </button>
          <button
            type="button"
            className="btn btn-primario btn-bloco"
            onClick={() => void confirmar()}
            disabled={salvando}
          >
            {salvando ? 'Salvando...' : textoBotao}
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="btn btn-primario btn-bloco"
          onClick={() => void confirmar()}
          disabled={salvando}
        >
          {salvando ? 'Salvando...' : textoBotao}
        </button>
      )}
    </>
  )
}
