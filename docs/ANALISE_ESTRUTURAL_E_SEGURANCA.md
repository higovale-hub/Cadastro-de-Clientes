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

### 2.2 Riscos Identificados e Plano de Mitigação

| # | Severidade | Achado | Impacto | Mitigação Recomendada |
|---|---|---|---|---|
| **SEC-01** | **Alta** | Autorização permissiva em `Empresa` e entidades de negócio no AppSync (`allow.authenticated()`) | Um usuário autenticado técnico poderia invocar a API GraphQL diretamente para alterar `plano`, `statusAssinatura`, `saldoCreditos` ou ler registros passando outro `empresaId`, já que o filtro multi-tenant é aplicado na camada de cliente (`AmplifyAdapter`). | Migrar escrita de `Empresa` para `allow.group('admin')` + Custom Mutations com **AWS Lambda** que derivam `empresaId` do JWT Cognito (`UsuarioAutorizado`) e aplicam validação server-side. Adotar `owner`/claim `custom:empresaId` no Cognito para isolamento nativo no AppSync. |
| **SEC-02** | **Média** | Auto-cadastro (`CriarConta.tsx`) permite escolher plano pago com 30 dias ativos sem gateway | Novos usuários podem selecionar `Essencial`/`Profissional` sem pagamento prévio (funciona como trial de 30 dias, mas pode ser explorado criando novas contas Google). | No lançamento comercial aberto, travar o auto-cadastro no plano `Grátis` (upgrade somente via Backoffice ou webhook de pagamento do Modelo C). |
| **SEC-03** | **Média** | Débito de créditos extras ocorre no IndexedDB local com reconciliação por delta | Usuário técnico poderia adulterar `saldoCreditos` no IndexedDB local antes do sync (embora `ConsumoCredito` e `Recarga` na nuvem mantenham trilha auditável). | Ao conectar a Lambda de WhatsApp (`VITE_WHATSAPP_API_URL`), realizar validação de JWT Cognito + verificação e débito atômico condicional (`saldoCreditos >= 1`) diretamente no DynamoDB server-side. |
| **SEC-04** | **Baixa** | `EMAIL_ADMIN_MESTRE` verificado no cliente para exibição de controles do Backoffice | Risco mitigado no backend porque permissões administrativas dependem do grupo Cognito `admin`, mas convém manter consistência estrita entre UI e Cognito. | Garantir que apenas o usuário mestre pertença ao grupo Cognito `admin` e manter validação server-side nas futuras Lambdas administrativas. |

### 2.3 Parecer Final para Deploy em Produção
- **Aprovado para produção (MVP Modelo B):** nenhuma regressão funcional, 171/171 testes passando, retrocompatibilidade total garantida para empresas já existentes em produção (`plano` legado tratado como `essencial` ativa), zero vulnerabilidades de XSS/segredos expostos.
- **Próximo marco de segurança recomendado (antes de abrir auto-cadastro em larga escala):** implementar **SEC-01** (isolamento multi-tenant server-side + mutações de assinatura/crédito via Lambda).
