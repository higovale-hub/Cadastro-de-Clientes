// Tipos "planos" (sem syncStatus) que trafegam entre o app e a nuvem.
// São o contrato do CloudAdapter, independente da implementação
// (Amplify real ou DynamoDB Local simulado).
//
// Multi-tenant: entidades de negócio carregam empresaId.

import type { PlanoEmpresa, StatusAssinatura } from '../../domain/planos'

export interface EmpresaRemota {
  id: string
  nome: string
  documento?: string | null
  documentoBusca?: string | null
  plano?: PlanoEmpresa | null
  statusAssinatura?: StatusAssinatura | null
  assinaturaValidaAte?: string | null
  valorMensal?: number | null
  saldoCreditos: number
  criadoEm: string
  atualizadoEm: string
}

export interface RecargaRemota {
  id: string
  empresaId: string
  creditos: number
  valorReais: number
  origem: string
  criadoEm: string
}

export interface ConsumoCreditoRemoto {
  id: string
  empresaId: string
  creditos: number
  motivo: string
  referenciaId?: string | null
  criadoEm: string
}

export interface ClienteRemoto {
  id: string
  empresaId: string
  nomeCompleto: string
  nomeBusca: string
  telefone: string
  documento?: string | null
  documentoBusca?: string | null
  email?: string | null
  endereco?: string | null
  criadoEm: string
  atualizadoEm: string
}

export interface DividaRemota {
  id: string
  empresaId: string
  clienteId: string
  descricao?: string | null
  valorTotal: number
  numeroParcelas: number
  diaVencimento: number
  primeiraData: string
  recorrente?: boolean | null
  status: 'ativa' | 'quitada'
  criadoEm: string
  atualizadoEm: string
}

export interface ParcelaRemota {
  id: string
  empresaId: string
  dividaId: string
  clienteId: string
  numero: number
  valor: number
  vencimento: string
  status: 'aberta' | 'paga'
  pagoEm?: string | null
  ultimoLembreteEm?: string | null
  atualizadoEm: string
}

export interface PagamentoRemoto {
  id: string
  empresaId: string
  parcelaId: string
  dividaId: string
  clienteId: string
  valorPago: number
  dataPagamento: string
}

export interface UsuarioAutorizadoRemoto {
  id: string
  empresaId: string
  email: string
  nome?: string | null
  papel: 'admin_empresa' | 'operador'
  criadoEm: string
  criadoPor?: string | null
}

// Interface única de "nuvem". As duas implementações (Amplify e DynamoDB
// Local) satisfazem este contrato, e a camada de sync depende só dele.
export interface CloudAdapter {
  readonly nome: string

  // Entidades de negócio (escopadas por empresaId quando informado).
  listarClientes(empresaId?: string): Promise<ClienteRemoto[]>
  listarDividas(empresaId?: string): Promise<DividaRemota[]>
  listarParcelas(empresaId?: string): Promise<ParcelaRemota[]>
  listarPagamentos(empresaId?: string): Promise<PagamentoRemoto[]>
  salvarCliente(item: ClienteRemoto): Promise<void>
  salvarDivida(item: DividaRemota): Promise<void>
  salvarParcela(item: ParcelaRemota): Promise<void>
  deletarParcela(id: string): Promise<void>
  criarPagamento(item: PagamentoRemoto): Promise<void>

  // Empresas / créditos.
  obterEmpresa(id: string): Promise<EmpresaRemota | null>
  listarEmpresas(): Promise<EmpresaRemota[]>
  salvarEmpresa(item: EmpresaRemota): Promise<void>
  removerEmpresa(id: string): Promise<void>
  listarRecargas(empresaId?: string): Promise<RecargaRemota[]>
  criarRecarga(item: RecargaRemota): Promise<void>
  listarConsumos(empresaId?: string): Promise<ConsumoCreditoRemoto[]>
  criarConsumo(item: ConsumoCreditoRemoto): Promise<void>

  // Usuários autorizados (por empresa).
  listarUsuariosAutorizados(empresaId?: string): Promise<UsuarioAutorizadoRemoto[]>
  buscarUsuarioPorEmail(email: string): Promise<UsuarioAutorizadoRemoto | null>
  criarUsuarioAutorizado(item: UsuarioAutorizadoRemoto): Promise<void>
  removerUsuarioAutorizado(id: string): Promise<void>

  // Custom Mutations seguras executadas em AWS Lambda (SEC-01, SEC-02, SEC-03).
  autoCadastrarEmpresa?(params: {
    nomeEmpresa: string
    documento?: string | null
    nomeAdmin?: string | null
  }): Promise<{ empresaId: string; plano: string; saldoCreditos: number }>
  consumirCreditosSeguro?(params: {
    consumoId: string
    creditos: number
    motivo: string
    referenciaId?: string | null
    empresaId?: string | null
  }): Promise<{ ok: boolean; consumoId: string; novoSaldo: number }>
  autorizarUsuarioSeguro?(params: {
    email: string
    nome?: string | null
    papel: 'admin_empresa' | 'operador'
    empresaId?: string | null
  }): Promise<{ id: string; empresaId: string; email: string; papel: string }>
  removerUsuarioSeguro?(usuarioId: string): Promise<{ ok: boolean; id: string }>
  enviarLembreteWhatsappSeguro?(params: {
    parcelaId: string
    empresaId?: string | null
  }): Promise<{
    modo: 'api' | 'assistido'
    enviadoEm: string
    novoSaldo: number
    mensagem: string
    linkWhatsapp: string | null
  }>
}
