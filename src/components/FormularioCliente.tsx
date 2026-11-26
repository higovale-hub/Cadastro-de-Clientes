import { useId, useState } from 'react'
import { mascararTelefone, mascararDocumento, rotuloTipoDocumento } from '../domain/mascaras'
import { validarDocumento, validarEmail } from '../domain/validacoes'
import type { DadosCliente } from '../db/repo'

interface FormularioClienteProps {
  // Valores iniciais (edição). Se ausente, começa vazio (cadastro).
  inicial?: Partial<DadosCliente>
  // Rótulo do botão de confirmação.
  textoBotao: string
  // Chamado com os dados válidos ao confirmar.
  onSubmit: (dados: DadosCliente) => Promise<void> | void
  salvando?: boolean
}

// Formulário compartilhado entre cadastro e edição de cliente.
// Aplica máscaras de telefone e documento e valida os campos obrigatórios.
export function FormularioCliente({
  inicial,
  textoBotao,
  onSubmit,
  salvando,
}: FormularioClienteProps) {
  const ids = {
    nome: useId(),
    telefone: useId(),
    documento: useId(),
    email: useId(),
    endereco: useId(),
  }

  const [nomeCompleto, setNomeCompleto] = useState(inicial?.nomeCompleto ?? '')
  const [telefone, setTelefone] = useState(mascararTelefone(inicial?.telefone ?? ''))
  const [documento, setDocumento] = useState(mascararDocumento(inicial?.documento ?? ''))
  const [email, setEmail] = useState(inicial?.email ?? '')
  const [endereco, setEndereco] = useState(inicial?.endereco ?? '')
  const [erros, setErros] = useState<{
    nome?: string
    telefone?: string
    documento?: string
    email?: string
  }>({})

  function validar(): boolean {
    const novos: { nome?: string; telefone?: string; documento?: string; email?: string } = {}
    if (!nomeCompleto.trim()) novos.nome = 'Informe o nome completo.'
    if (!telefone.trim()) novos.telefone = 'Informe o telefone.'
    // Documento e e-mail são opcionais: só valida se preenchidos.
    if (documento.trim() && !validarDocumento(documento)) {
      novos.documento = 'Documento inválido. Verifique o CPF ou CNPJ.'
    }
    if (email.trim() && !validarEmail(email)) {
      novos.email = 'E-mail inválido.'
    }
    setErros(novos)
    return Object.keys(novos).length === 0
  }

  // Valida o documento ao sair do campo (blur), mostrando o erro na hora.
  function validarDocumentoCampo() {
    setErros((prev) => ({
      ...prev,
      documento:
        documento.trim() && !validarDocumento(documento)
          ? 'Documento inválido. Verifique o CPF ou CNPJ.'
          : undefined,
    }))
  }

  // Valida o e-mail ao sair do campo (blur).
  function validarEmailCampo() {
    setErros((prev) => ({
      ...prev,
      email: email.trim() && !validarEmail(email) ? 'E-mail inválido.' : undefined,
    }))
  }

  async function confirmar() {
    if (!validar()) return
    await onSubmit({ nomeCompleto, telefone, documento, email, endereco })
  }

  return (
    <>
      <div className="card">
        <div className="form-group">
          <label htmlFor={ids.nome}>
            Nome completo <span className="obrigatorio">*</span>
          </label>
          <input
            id={ids.nome}
            value={nomeCompleto}
            onChange={(e) => {
              setNomeCompleto(e.target.value)
              if (erros.nome) setErros((prev) => ({ ...prev, nome: undefined }))
            }}
            placeholder="Ex.: Maria Silva"
            aria-invalid={Boolean(erros.nome)}
            autoFocus
          />
          {erros.nome && (
            <div className="form-erro" role="alert">
              {erros.nome}
            </div>
          )}
        </div>

        <div className="form-group">
          <label htmlFor={ids.telefone}>
            Telefone <span className="obrigatorio">*</span>
          </label>
          <input
            id={ids.telefone}
            value={telefone}
            onChange={(e) => {
              setTelefone(mascararTelefone(e.target.value))
              if (erros.telefone) setErros((prev) => ({ ...prev, telefone: undefined }))
            }}
            placeholder="Ex.: (11) 90000-0000"
            inputMode="tel"
            aria-invalid={Boolean(erros.telefone)}
          />
          {erros.telefone && (
            <div className="form-erro" role="alert">
              {erros.telefone}
            </div>
          )}
        </div>

        <div className="form-group">
          <label htmlFor={ids.documento}>
            Documento
            {rotuloTipoDocumento(documento) && (
              <span className="badge badge-quitada badge-inline">
                {rotuloTipoDocumento(documento)}
              </span>
            )}
          </label>
          <input
            id={ids.documento}
            value={documento}
            onChange={(e) => {
              setDocumento(mascararDocumento(e.target.value))
              if (erros.documento) setErros((prev) => ({ ...prev, documento: undefined }))
            }}
            onBlur={validarDocumentoCampo}
            placeholder="CPF ou CNPJ"
            inputMode="numeric"
            aria-invalid={Boolean(erros.documento)}
          />
          {erros.documento && (
            <div className="form-erro" role="alert">
              {erros.documento}
            </div>
          )}
        </div>

        <div className="form-group">
          <label htmlFor={ids.email}>E-mail</label>
          <input
            id={ids.email}
            value={email}
            onChange={(e) => {
              setEmail(e.target.value.trim())
              if (erros.email) setErros((prev) => ({ ...prev, email: undefined }))
            }}
            onBlur={validarEmailCampo}
            placeholder="email@exemplo.com"
            inputMode="email"
            aria-invalid={Boolean(erros.email)}
          />
          {erros.email && (
            <div className="form-erro" role="alert">
              {erros.email}
            </div>
          )}
        </div>

        <div className="form-group form-group-compacto">
          <label htmlFor={ids.endereco}>Endereço</label>
          <textarea
            id={ids.endereco}
            value={endereco}
            onChange={(e) => setEndereco(e.target.value)}
            placeholder="Rua, número, bairro, cidade"
            rows={2}
          />
        </div>
      </div>

      <button className="btn btn-primario btn-bloco" onClick={confirmar} disabled={salvando}>
        {salvando ? 'Salvando...' : textoBotao}
      </button>
    </>
  )
}
