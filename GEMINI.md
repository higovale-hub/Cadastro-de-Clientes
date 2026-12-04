# GEMINI.md — Contexto Técnico Centralizado (Controle de Clientes)

Este arquivo centraliza toda a documentação técnica, regras de negócio, arquitetura, segurança e convenções do projeto **Controle de Clientes** para facilitar o entendimento rápido por assistentes de IA (Gemini) e desenvolvedores.

---

## 1. Visão Geral do Projeto

- **Nome:** Controle de Clientes (PWA *offline-first* e *multi-tenant*).
- **Objetivo:** Cadastro e gestão de clientes, dívidas parceladas, mensalidades recorrentes, notificações de vencimento, cobrança via WhatsApp e gestão multi-empresa (Backoffice).
- **Stack:**
  - **Frontend:** React 18, TypeScript 5.5, Vite 5, React Router v6, `vite-plugin-pwa` (Workbox `generateSW`), CSS modular (sem framework externo).
  - **Banco Local (Offline-first):** Dexie 4 (IndexedDB, banco `controle-de-clientes`, versão 4).
  - **Backend / Nuvem:** AWS Amplify Gen 2 (`@aws-amplify/backend` 1.25.1) — Amazon Cognito (Google OAuth + grupo `admin`), AWS AppSync (GraphQL), Amazon DynamoDB (com GSIs) e AWS Lambda (Node 20).
  - **Planilhas:** `xlsx` (carregado sob demanda em *lazy chunk*).
  - **Testes:** Vitest 2 + jsdom + Testing Library (46 arquivos / 207 testes).
- **Produção:**
  - **URL:** https://main.dk39pmle9opre.amplifyapp.com/
  - **AWS Amplify App ID:** `dk39pmle9opre` | **Branch:** `main` | **Região:** `us-east-1`
  - **Repositório GitHub:** `https://github.com/higovale-hub/Cadastro-de-Clientes.git`

---

## 2. Estrutura de Diretórios

```text
amplify/
  auth/resource.ts                  # Cognito + Google OAuth (secrets) + grupo "admin"
  data/resource.ts                  # Schema AppSync/DynamoDB, GSIs, regras de auth e Custom Mutations
  functions/
    seguranca-tenant/               # Lambda SEC-01/SEC-02 (auto-cadastro Grátis, débito atômico, usuários)
    enviar-whatsapp/                # Lambda SEC-03 (JWT Cognito, Meta Cloud API, débito condicional atômico)
  backend.ts                        # Wire-up CDK com menor privilégio IAM por tabela (resourceGroupName: 'data')
public/
  favicon.svg, icon-*-v2.png        # Identidade visual verde-esmeralda (versionada -v2 + maskable full-bleed)
  sw-notifications.js               # Handler notificationclick importado pelo Service Worker PWA
src/
  domain/                           # Regras puras (zero React/Dexie/AWS):
    dates.ts                        # Datas YYYY-MM-DD sem timezone, addMonths, addDays, formatBR
    money.ts                        # Conversão reais <-> centavos e formatação BRL
    text.ts                         # Normalização sem acento, apenasDigitos, busca fuzzy (pontuarNome)
    mascaras.ts                     # Máscaras telefone, CPF/CNPJ e moeda BRL
    validacoes.ts                   # Validação de telefone BR, CPF/CNPJ (dígito verificador), e-mail
    validacoesDivida.ts             # Validação do formulário de dívida (parcelada e recorrente)
    parcelas.ts                     # Geração/rateio de parcelas, vencimentos, edição e gerarProximaParcelaRecorrente
    planos.ts                       # Planos (Grátis/Essencial/Profissional), carência, limites e MRR
    creditos.ts                     # Extrato consolidado e rótulos de recargas/consumos extras
    lembreteWhatsapp.ts             # Telefone E.164 BR, template de cobrança, anti-duplicidade diária, selo
    notificacoes.ts                 # Detecção de vencimentos do dia e resumo de notificações
    relatorios.ts                   # Motor puro dos 6 relatórios (Aging, Previsão, Caixa, Extrato, MRR, Ranking)
    exportacaoRelatorios.ts         # Exportação .xlsx (lazy chunk) e .csv (UTF-8 BOM ;)
    lote.ts / planilha.ts           # Parse/validação de planilhas (.xlsx/.xls/.ods/.csv) e modelos
    contato.ts                      # Links tel:, wa.me e sms:
  db/
    types.ts                        # Entidades locais (Empresa, Cliente, Divida, Parcela, Pagamento, etc.)
    db.ts                           # Definição Dexie v4 + limparDadosLocais()
    tenant.ts                       # empresaAtivaId (localStorage) + garantirEmpresaOffline()
    repo.ts                         # Repositório transacional (clientes, dívidas, baixas, créditos, vencimentos)
    loteRepo.ts                     # Persistência em lote + relatório + sync imediato
  aws/
    config.ts / client.ts           # Bootstrap Amplify + generateClient<Schema>()
    constants.ts                    # EMAIL_ADMIN_MESTRE ('higovale@gmail.com') e normalizarEmail
    auth.tsx                        # Contexto de auth (offline, dev, cognito), super-admin e troca de painel
    adapters/
      types.ts                      # Contrato único CloudAdapter (+ Custom Mutations opcionais)
      index.ts                      # Seleção dinâmica (off | local | amplify) com lazy import
      amplifyAdapter.ts             # Implementação produção (AppSync models + Custom Mutations + paginação)
      dynamoLocalAdapter.ts         # Implementação simulação Docker (QueryCommand em GSI com fallback Scan)
    sync.ts                         # Motor offline <-> nuvem (tombstones -> créditos -> push -> pull LWW)
    empresas.ts                     # CRUD empresas, planos, renovação (+30d/+12m), recargas, auto-cadastro
    usuarios.ts                     # Gestão de usuários autorizados (delegando às Lambdas em produção)
  services/
    notificacoes.ts                 # Notification API + ServiceWorkerRegistration.showNotification + dedupe diária
    lembreteWhatsapp.ts             # Orquestração de envio (Lambda em produção / modo assistido / fallback)
  components/                       # Header, LogoMarca, Icones, PopoverInfo, SinoNotificacoes, SeloSaldo,
                                    # StatusSync, StatusConexao, BannerAssinatura, MonitorNotificacoesVencimento,
                                    # ModalConfirmacao, ModalRecarga, ModalAssinatura, FormularioCliente,
                                    # FormularioDivida, GuardaAcesso, Toast, relatorios/*
  pages/                            # Inicio, NovoCliente, EditarCliente, CadastroLote, BuscarCliente,
                                    # ListaClientes, PaginaCliente, NovaDivida, EditarDivida, ExtratoCreditos,
                                    # Relatorios, UsuariosEmpresa, CriarConta, Backoffice, NovaEmpresaBackoffice,
                                    # RelatorioBackoffice, Login, AcessoNegado
  styles/                           # tokens.css, base.css, layout.css, componentes.css, relatorios.css
tests/                              # 46 suítes / 207 testes (domínio, db, aws, Lambdas, components, pages)
docs/                               # Documentação detalhada por tópico
```

---

## 3. Regras de Negócio (Fonte da Verdade)

### 3.1 Monetização Híbrida (Modelo B)
1. **Planos de Assinatura Mensal (`src/domain/planos.ts`):**
   - **Grátis (R$ 0/mês):** até 15 clientes, 1 usuário, sem cadastro em lote, sem mensalidade recorrente.
   - **Essencial (R$ 29,90/mês):** clientes e dívidas ilimitados, até 3 usuários, cadastro em lote e mensalidades recorrentes.
   - **Profissional (R$ 59,90/mês):** tudo do Essencial, até 10 usuários e automação de cobrança WhatsApp.
   - **Retrocompatibilidade:** empresas legadas sem `plano` no DynamoDB são tratadas como `essencial` com status `ativa`.
   - **Carência e Suspensão:** após `assinaturaValidaAte`, há **5 dias de carência** (`carencia`, faixa amarela). Após 5 dias (ou bloqueio manual), passa a `suspensa` (faixa vermelha): entra em **modo somente leitura** — consultas e baixas de parcelas continuam liberadas, mas novos cadastros de clientes, dívidas, lote e usuários são bloqueados.
2. **Carteira de Créditos Extras (`src/domain/creditos.ts`, `/empresa/creditos`):**
   - Cadastrar clientes (individual ou em lote), criar dívidas e dar baixa em parcelas **não consomem créditos** (cobertos pelo plano).
   - Créditos pré-pagos (tokens) são consumidos em **serviços extras e operações tarifadas**: `lembrete_whatsapp` (1 token), **`edicao_divida` (1 token por alteração efetiva de dívida existente)** e futuro `consulta_documento`.
   - Ter saldo `0` não bloqueia cadastros, consultas ou baixas, mas bloqueia serviços que exigem tokens (ex.: cobrar via WhatsApp ou alterar dívida existente).
   - Extrato unificado mescla `Recarga` (recargas + renovações de assinatura) e `ConsumoCredito`, resolvendo nomes de clientes, parcelas e dívidas.

### 3.2 Dívidas, Parcelas e Mensalidade Recorrente
- Todos os cálculos monetários usam **centavos inteiros** (`reaisToCentavos`/`centavosToReais`); eventual resto de divisão vai para a última parcela.
- Se `diaVencimento` não existir no mês (ex.: dia 31 em fevereiro), ajusta para o último dia do mês (`dateForDayOfMonth`).
- **Edição de dívida (`editarDivida` / `EditarDivida.tsx`):**
  - Preserva todas as parcelas já `paga`, substitui apenas as `aberta` (numerando a partir de `maiorNumeroPago + 1`) e grava tombstones das removidas em `db.delecoesPendentes` para não ressuscitarem no sync.
  - **Cobrança de 1 token (`CUSTO_EDICAO_DIVIDA = 1`):** aplica-se a todos os planos. Se nenhum campo relevante mudou (`houveAlteracaoDivida`), exibe Toast *"Nenhuma alteração detectada."* sem cobrar nem abrir modal. Antes de gravar, abre `ModalConfirmacao` com prévia de saldo (`X → X - 1`); na confirmação, atualiza dívida/parcelas/tombstones, debita `saldoCreditos` e registra `ConsumoCredito` (`motivo: 'edicao_divida'`, `referenciaId: dividaId`) atomicamente na mesma transação Dexie (sincronizado via Lambda `consumirCreditosEmpresa`). Assinatura `suspensa` tem precedência sobre saldo insuficiente.
- **Mensalidade recorrente (`Divida.recorrente === true`):**
  - No formulário (`FormularioDivida`), desabilita o campo **Nº de parcelas**, exibe **Valor da mensalidade (R$)** e **Data de vencimento** (sincronizando automaticamente o dia mensal).
  - Ao dar baixa em uma mensalidade (`baixarParcela`) de dívida recorrente ativa sem outra parcela em aberto, gera automaticamente a cobrança do mês seguinte (`gerarProximaParcelaRecorrente`) mantendo `divida.status = 'ativa'`.
  - `baixarDividaInteira` quita o aberto e marca `status = 'quitada'`, **encerrando a recorrência**.

### 3.3 Cadastro em Lote (`/clientes/lote`)
- Disponível para planos `Essencial` e `Profissional`.
- Baixa modelos `.xlsx`, `.csv` (UTF-8 BOM `;`) e `.ods`; aceita upload de `.xlsx`, `.xls`, `.ods`, `.csv`.
- Cabeçalho de cliente (`nome_completo`, `telefone`, `documento`, `email`, `endereco`) + blocos extensíveis `divida_{N}_descricao`, `divida_{N}_valor_total`, `divida_{N}_numero_parcelas`, `divida_{N}_dia_vencimento`, `divida_{N}_primeira_data`.
- Reporta erros categorizados (`conexao`, `formato_arquivo`, `formato_cabecalho`, `formato_conteudo`, `saldo_insuficiente`) e permite exportar erros em CSV.

### 3.4 Notificações de Vencimento e Lembrete WhatsApp
- **Notificações do dia:** `listarVencimentosHoje()` alimenta o `SinoNotificacoes` (no `Header`), o banner no `Inicio`, o selo **Vence hoje** (`ListaClientes` / `PaginaCliente`) e o `MonitorNotificacoesVencimento` (notificação nativa via `ServiceWorkerRegistration.showNotification` com deduplicação diária por empresa em `localStorage` e clique tratado em `public/sw-notifications.js`).
- **Lembrete WhatsApp (1 crédito extra):** botão **Cobrar** nas parcelas abertas da `PaginaCliente` com prévia no `ModalConfirmacao`. Valida telefone BR E.164, duplicidade diária (`Parcela.ultimoLembreteEm`) e saldo; debita **somente após confirmação do envio** e exibe o selo `Lembrete enviado em DD/MM às HH:mm`.

### 3.5 Central de Relatórios (`/relatorios`, `docs/RELATORIOS.md`)
- Liberada para **todos os planos** (inclusive com assinatura `suspensa` em modo somente leitura) e **100% offline** sobre o Dexie local (`carregarBaseRelatorios()`), isolada por `empresaId`.
- Acessível pelo `Header` (atalho `Relatórios`), tela `Inicio` e, no caso do Extrato Individual, também por botão **Extrato / PDF** direto na `PaginaCliente` (`/relatorios?aba=extrato&clienteId=<id>`).
- 6 relatórios com exportação `.xlsx` (lazy chunk `xlsx`) e `.csv` (UTF-8 BOM `;`): **Inadimplência (Aging `1–15d`, `16–30d`, `31–60d`, `+60d`)**, **Previsão de Recebimentos** (`7/15/30/90d` ou personalizado, separando parceladas e recorrentes), **Caixa do Período** (`Hoje`, `Mês atual`, `Mês anterior`, `Últimos 30 dias` com baixa no prazo vs atraso), **Extrato Individual do Cliente** (com `@media print` para PDF limpo), **Receita Recorrente (MRR do Cliente)** e **Ranking de Clientes** (`Bom Pagador`, `Atenção`, `Risco` com filtro e ordenação dinâmica).

### 3.6 Backoffice e Troca de Painel (Exclusivo Super-Admin)
- Apenas `higovale@gmail.com` (`EMAIL_ADMIN_MESTRE`) + grupo Cognito `admin` acessa o Backoffice (`/backoffice`).
- Exibe **MRR estimado**, total de empresas, clientes e créditos extras; permite criar empresa com plano/validade, renovar assinatura (`+30 dias` / `+12 meses`), editar plano/status (`ModalAssinatura`), recarregar créditos (`ModalRecarga`), gerar relatório CSV (`/backoffice/relatorio`) e **entrar no painel de qualquer empresa** (`entrarNoPainelEmpresa`) com faixa exclusiva de retorno (`voltarParaBackoffice`).

---

## 4. Arquitetura de Dados, Segurança e Sync

### 4.1 Modelo de Dados e Autorização AppSync (`amplify/data/resource.ts`)
Todas as entidades de negócio carregam `empresaId` com GSI (`secondaryIndexes`):

| Modelo | Índices | Autorização AppSync |
|---|---|---|
| `Empresa` | PK `id` | `admin`: total · `authenticated`: **`read` apenas** |
| `Recarga` | GSI `empresaId` + `criadoEm` | `admin`: total · `authenticated`: **`read` apenas** |
| `ConsumoCredito` | GSI `empresaId` + `criadoEm` | `admin`: total · `authenticated`: **`read` apenas** |
| `UsuarioAutorizado` | GSIs `email`, `empresaId` | `admin`: total · `authenticated`: **`read` apenas** |
| `Cliente`, `Divida`, `Parcela` | GSI `empresaId` | `admin` e `authenticated` (filtrado por `empresaId` no adapter/sync) |
| `Pagamento` | GSI `empresaId` | `admin`: total · `authenticated`: `read`, `create` (imutável) |

### 4.2 Lambdas Seguras (SEC-01, SEC-02 e SEC-03)
Ambas agrupadas em `resourceGroupName: 'data'` (evita dependência circular no CloudFormation) com permissões IAM de menor privilégio em `amplify/backend.ts` e validação nativa de **JWT Cognito** via AppSync:

1. **`seguranca-tenant`** (`amplify/functions/seguranca-tenant/handler.ts`):
   - `autoCadastrarEmpresa`: extrai `email` do JWT Cognito e cria `Empresa` (forçosamente `plano: 'gratis'`, `valorMensal: 0`, `saldoCreditos: 0` — **SEC-02**) + `UsuarioAutorizado` (`admin_empresa`) via `TransactWriteCommand` atômico.
   - `consumirCreditosEmpresa`: deriva `empresaId` do JWT no servidor e executa `TransactWriteCommand` condicional (`saldoCreditos >= :qtd`) + `Put` idempotente em `ConsumoCredito`.
   - `autorizarUsuarioEmpresa` / `removerUsuarioEmpresa`: exigem papel `admin_empresa` no mesmo tenant, validam limite de usuários do plano e impedem auto-remoção e deleção cross-tenant.
2. **`enviar-whatsapp`** (`amplify/functions/enviar-whatsapp/handler.ts`):
   - `enviarLembreteWhatsapp`: valida JWT Cognito, deriva `empresaId`, verifica pertencimento de `Parcela`/`Cliente`/`Divida`, telefone E.164 e anti-duplicidade diária.
   - Se `WHATSAPP_API_URL` e `WHATSAPP_ACCESS_TOKEN` estiverem configurados como variáveis de ambiente na Lambda (nunca no frontend), dispara pela Meta Cloud API (timeout 12s) **antes** do débito; se falhar, aborta sem debitar.
   - Executa `TransactWriteCommand` condicional atômico (`saldoCreditos >= 1`), registra `ConsumoCredito` (`lembrete_whatsapp`) e atualiza `Parcela.ultimoLembreteEm`.

### 4.3 Motor de Sincronização (`src/aws/sync.ts`)
1. `agendarSync()` aplica debounce de 2s após mutações locais (também dispara ao evento `online`).
2. Ordem de execução: `pushDelecoes` (tombstones) → `pushConsumosEReconciliarSaldo` (via Lambda `consumirCreditosEmpresa` em produção) → `pushClientes` / `pushDividas` / `pushParcelas` / `pushPagamentos` → `pullTudo` (Last-Write-Wins por `atualizadoEm`, respeitando isolamento `empresaId` e tombstones pendentes).
3. `sair()`, `entrarNoPainelEmpresa()` e `voltarParaBackoffice()` sempre executam `limparDadosLocais()` no IndexedDB.

### 4.4 Variáveis de Ambiente e Segredos
- **Frontend (`.env*` / Amplify Hosting):**
  - `VITE_CLOUD_MODE`: `'off' | 'local' | 'amplify'`
  - `VITE_AUTH_MODE`: `'off' | 'dev' | 'cognito'`
- **Backend (Amplify Secrets / Env das Lambdas — nunca no frontend):**
  - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (Cognito OAuth)
  - `WHATSAPP_API_URL`, `WHATSAPP_ACCESS_TOKEN` (opcionais na Lambda `enviar-whatsapp` para ativar Meta Cloud API; sem eles opera em modo assistido `wa.me` com débito atômico server-side).

---

## 5. Convenções Obrigatórias de Código e Operação

- **Idioma:** código de domínio/UI, documentação e comunicação sempre em **Português do Brasil (pt-BR)**.
- **Estilos:** tema verde-esmeralda definido em `src/styles/tokens.css` (`--primaria`, `--gradiente-marca`, `--gradiente-suave`). **Nunca usar estilos inline (`style={{`)** em arquivos `.tsx`.
- **Ícones e Modais:** **nunca usar emojis como ícones de UI** (usar `<Icone nome="..." />` de `src/components/Icones.tsx`); **nunca usar `window.confirm`, `window.alert` ou `window.prompt`** (usar `ModalConfirmacao`, `ModalRecarga`, `ModalAssinatura`).
- **Node 22+ `navigator.onLine`:** sempre checar `navigator.onLine === false` (nunca `!navigator.onLine`).
- **Testes Vitest:** declarar variáveis usadas em `vi.mock` via `vi.hoisted(() => ...)`; testes `.ts` que acessam `window`/`localStorage` devem iniciar com `// @vitest-environment jsdom`.
- **Retrocompatibilidade em Produção:** nunca alterar atributos imutáveis do Cognito User Pool existente; novos campos no `amplify/data/resource.ts` devem ser opcionais para manter compatibilidade com registros antigos no DynamoDB.
- **Git:** **NUNCA executar `git add .`** — existe uma pasta local não rastreada `y/` na raiz que não faz parte do repositório. Sempre fazer stage com caminhos explícitos (`amplify/`, `docs/`, `public/`, `src/`, `tests/`, `README.md`, `GEMINI.md`, etc.).
- **`package-lock.json`:** ao alterar dependências em `package.json`, validar com `npm ci --dry-run` (o Amplify Hosting usa `npm ci`).

---

## 6. Comandos Principais

```bash
npm run dev                               # app em http://localhost:5173
npm test                                  # 46 suítes / 207 testes (Vitest)
npm run lint                              # tsc --noEmit (frontend)
npx tsc -p amplify/tsconfig.json --noEmit # validação TypeScript do backend + Lambdas
npm run build                             # tsc -b && vite build (gera dist/ + PWA)

# Simulação local com Docker (DynamoDB Local :8001 + Admin UI :8002)
npm run sim:up
npm run sim:tabelas
npm run sim:seed

# Deploy em produção (pipeline automático ao fazer push na branch main)
git push origin main
aws amplify list-jobs --app-id dk39pmle9opre --branch-name main --region us-east-1 --max-results 3
```

---

## 7. Documentos Detalhados de Referência

- [README.md](README.md) — Guia rápido de execução e visão geral
- [AWS_SETUP.md](AWS_SETUP.md) — Configuração de Google OAuth, grupo `admin`, Amplify Gen 2 e Meta Cloud API
- [docs/ARQUITETURA_BACKEND.md](docs/ARQUITETURA_BACKEND.md) — Detalhamento de multi-tenant, GSIs, Lambdas, sync e Modelo B
- [docs/ANALISE_ESTRUTURAL_E_SEGURANCA.md](docs/ANALISE_ESTRUTURAL_E_SEGURANCA.md) — Auditoria estrutural e histórico SEC-01/02/03
- [docs/COMPONENTES_UI.md](docs/COMPONENTES_UI.md) — Catálogo de modais, popovers, notificações e formulários
- [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) — Paleta verde-esmeralda, tipografia e padrões visuais
- [docs/CADASTRO_EM_LOTE.md](docs/CADASTRO_EM_LOTE.md) — Especificação completa de planilhas e erros de importação
- [docs/RELATORIOS.md](docs/RELATORIOS.md) — Central de Relatórios financeiros, de carteira, exportação e impressão PDF
- [docs/TESTES_FRONTEND.md](docs/TESTES_FRONTEND.md) — Convenções e estrutura da suíte de testes
