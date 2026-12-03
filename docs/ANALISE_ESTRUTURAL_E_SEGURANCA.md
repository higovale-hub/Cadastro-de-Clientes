# Análise Estrutural e Avaliação de Segurança

Relatório consolidado após a entrega das histórias do **Modelo B (Monetização Híbrida — US-01 a US-04)** no projeto **Controle de Clientes**.

---

## 1. Análise Estrutural do Código

### 1.1 Organização e Separação de Responsabilidades
A base de código totaliza **75 arquivos em `src/`**, **4 arquivos em `amplify/`** e **38 arquivos de teste em `tests/`**, organizados em camadas bem delimitadas e com fluxo unidirecional de dependências:

| Camada | Diretório | Responsabilidade | Acoplamento |
|---|---|---|---|
| **Domínio puro** | `src/domain/` | Regras de negócio determinísticas (datas, dinheiro em centavos, parcelas/recorrência, planos/assinaturas, extrato de créditos, lembretes WhatsApp, notificações, validações, lote/planilha) | Zero dependência de React, Dexie ou AWS — 100% testável isoladamente |
| **Persistência local** | `src/db/` | Dexie/IndexedDB v4 (`db.ts`), contexto multi-tenant (`tenant.ts`), repositório transacional (`repo.ts`) e importação em lote (`loteRepo.ts`) | Depende apenas de `domain/` e `aws/sync` (disparo assíncrono) |
| **Nuvem & Sync** | `src/aws/` | Autenticação Cognito (`auth.tsx`), contrato `CloudAdapter` (`adapters/types.ts`), implementações `AmplifyAdapter` e `DynamoLocalAdapter`, motor de sincronização (`sync.ts`) e serviços administrativos (`empresas.ts`, `usuarios.ts`) | Isolado via interface `CloudAdapter` (troca transparente entre offline, DynamoDB Local e AWS Amplify) |
| **Serviços** | `src/services/` | Integrações com APIs de navegador/externas (`notificacoes.ts`, `lembreteWhatsapp.ts`) | Plugável por injeção de provedor |
| **UI & Estilos** | `src/components/`, `src/pages/`, `src/styles/` | Componentes reutilizáveis acessíveis (`ModalConfirmacao`, `ModalAssinatura`, `ModalRecarga`, `PopoverInfo`, `SinoNotificacoes`, `BannerAssinatura`, `FormularioDivida`), páginas e CSS modular por domínio | Zero estilos inline (`style={{`), zero diálogos nativos (`window.confirm/alert/prompt`), ícones SVG centralizados |

### 1.2 Qualidade, Cobertura e Bundle
- **Tipagem estrita:** `tsc --noEmit`, `tsc -b` e `tsc -p amplify/tsconfig.json --noEmit` passam com **0 erros**.
- **Testes automatizados:** **37 arquivos / 171 testes unitários e de componentes** passando em ~6s via Vitest + Testing Library (cobrindo domínio, repositório, sync, adapters, planos, créditos, WhatsApp, notificações, lote e telas).
- **Code splitting e PWA:**
  - `xlsx` (429 kB / 143 kB gzip), `amplifyAdapter` (133 kB / 38 kB gzip) e `dynamoLocalAdapter` (174 kB / 55 kB gzip) carregados sob demanda (*lazy chunks*), mantendo o bundle inicial em **486 kB (149 kB gzip)** e CSS em **22 kB (4,8 kB gzip)**.
  - Service Worker gerado via `vite-plugin-pwa` com 24 entradas em precache e tratamento de `notificationclick` (`public/sw-notifications.js`).

### 1.3 Oportunidades Estruturais de Evolução (Médio Prazo)
1. **Modularizar `src/db/repo.ts` (~650 linhas):** já concentra clientes, dívidas, parcelas, notificações e créditos; pode ser fatiado em `clientesRepo.ts`, `dividasRepo.ts` e `creditosRepo.ts` mantendo re-exports em `repo.ts`.
2. **Unificar a suíte de testes de página:** adicionar testes de fluxo completo de `ExtratoCreditos` e `PaginaCliente` (envio de lembrete + baixa recorrente) com Dexie em memória (`fake-indexeddb`).
3. **Migrar regras de faturamento para backend:** preparar Lambdas no Amplify Gen 2 quando o gateway de pagamentos (Modelo C) e a Meta Cloud API forem contratados.

---

## 2. Avaliação de Segurança

### 2.1 Verificação Estática (Achados = 0)
Varredura realizada em `src/` e `amplify/`:
- **XSS / DOM Injection:** 0 ocorrências de `dangerouslySetInnerHTML`, `innerHTML`, `eval()` ou `new Function()`.
- **Segredos no código-fonte:** 0 chaves, senhas ou tokens hardcoded; credenciais OAuth do Google usam `secret()` do Amplify Gen 2 ([amplify/auth/resource.ts](../amplify/auth/resource.ts)).
- **Reverse Tabnabbing & URL Injection:** abertura de links WhatsApp usa `normalizarTelefoneWhatsappBR` (apenas dígitos), `encodeURIComponent` e `window.open(..., '_blank', 'noopener,noreferrer')`. Endpoint externo `VITE_WHATSAPP_API_URL` exige `https://` (ou `http://localhost` em dev) e aplica timeout via `AbortController` (15s).
- **Higienização de sessão multi-tenant:** `sair()`, `entrarNoPainelEmpresa()` e `voltarParaBackoffice()` cancelam sincronizações agendadas e limpam integralmente o IndexedDB local (`limparDadosLocais()`).
- **Trilha de auditoria imutável:** no AppSync (`amplify/data/resource.ts`), `Pagamento`, `Recarga` e `ConsumoCredito` restringem usuários não-admin a `read` e `create` (proibindo `update` e `delete`).

### 2.2 Riscos Identificados e Status de Mitigação

| # | Severidade | Achado | Status | Solução Implementada |
|---|---|---|---|---|
| **SEC-01** | **Alta** | Autorização permissiva em `Empresa`, `Recarga`, `ConsumoCredito` e `UsuarioAutorizado` no AppSync | **Mitigado** | Em [amplify/data/resource.ts](../amplify/data/resource.ts), `Empresa`, `Recarga`, `ConsumoCredito` e `UsuarioAutorizado` foram restringidos a `allow.group('admin')` + `allow.authenticated().to(['read'])`. Mutações sensíveis agora passam pela Lambda [seguranca-tenant](../amplify/functions/seguranca-tenant/handler.ts) via Custom Mutations AppSync autenticadas por JWT Cognito, derivando `empresaId` e papel `admin_empresa` server-side no DynamoDB. |
| **SEC-02** | **Média** | Auto-cadastro (`CriarConta.tsx`) permitia escolher plano pago sem gateway | **Resolvido** | [CriarConta.tsx](../src/pages/CriarConta.tsx) travado exclusivamente no plano **Grátis**; além disso, a Lambda `autoCadastrarEmpresa` força server-side `plano: 'gratis'`, `valorMensal: 0` e `saldoCreditos: 0` usando o e-mail verificado do JWT Cognito. |
| **SEC-03** | **Média** | Débito de créditos extras no cliente sem validação condicional server-side | **Resolvido** | Criada a Lambda [enviar-whatsapp](../amplify/functions/enviar-whatsapp/handler.ts) (e `consumirCreditosEmpresa` na `seguranca-tenant`) com autenticação JWT Cognito nativa via AppSync, verificação de tenant e **`TransactWriteCommand` condicional atômico (`saldoCreditos >= :custo`)** no DynamoDB. Credenciais da Meta Cloud API (`WHATSAPP_API_URL` e `WHATSAPP_ACCESS_TOKEN`) ficam exclusivamente em variáveis de ambiente da Lambda, nunca no frontend. |
| **SEC-04** | **Baixa** | `EMAIL_ADMIN_MESTRE` verificado no cliente para exibição de controles do Backoffice | **Monitorado** | Permissões administrativas no backend dependem exclusivamente do grupo Cognito `admin` (tanto no AppSync quanto nas Lambdas). |

### 2.3 Como ativar a Meta Cloud API na Lambda `enviar-whatsapp`
Quando contratar a API oficial do WhatsApp Business (Meta), basta definir duas variáveis de ambiente na função Lambda **`enviar-whatsapp`** no Console da AWS (ou via Amplify Secrets):
- `WHATSAPP_API_URL`: ex. `https://graph.facebook.com/v20.0/<PHONE_NUMBER_ID>/messages`
- `WHATSAPP_ACCESS_TOKEN`: token permanente da Meta Cloud API

Sem alterar código, a Lambda passa a disparar automaticamente pela Meta Cloud API antes do débito atômico de 1 crédito no DynamoDB.

### 2.4 Parecer Final para Deploy em Produção
- **Aprovado para produção (endurecido — SEC-01, SEC-02 e SEC-03 aplicados):** escrita direta em tabelas críticas bloqueada no AppSync, auto-cadastro travado no plano Grátis no frontend e no backend, débito atômico condicional server-side nas Lambdas com princípio do menor privilégio IAM em [amplify/backend.ts](../amplify/backend.ts).
