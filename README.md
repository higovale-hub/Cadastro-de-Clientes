# Controle de Clientes (PWA)

Aplicativo **PWA offline-first** e **multi-tenant** para cadastro e controle de clientes, dívidas parceladas, mensalidades recorrentes, notificações de vencimento e cobrança via WhatsApp, com sincronização em nuvem via **AWS Amplify Gen 2**.

- **Produção:** https://main.dk39pmle9opre.amplifyapp.com/

---

## Principais Funcionalidades

- **Cadastro de clientes e dívidas:** individual e **Cadastro em lote** via planilhas `.xlsx`, `.csv`, `.ods` e `.xls` com múltiplas dívidas por cliente e relatório de erros exportável ([docs/CADASTRO_EM_LOTE.md](docs/CADASTRO_EM_LOTE.md)).
- **Dívidas parceladas e mensalidades recorrentes:** cálculo em centavos, prévia em tempo real, edição preservando parcelas pagas e renovação automática de mensalidades recorrentes ao dar baixa.
- **Notificações de vencimento do dia:** sino com contador no cabeçalho, banner na tela inicial, selo **Vence hoje** e alertas nativos do navegador/PWA com clique abrindo o cadastro do cliente.
- **Central de Relatórios (`/relatorios`):** 6 relatórios 100% offline (Inadimplência/Aging, Previsão de Recebimentos, Caixa do Período, Extrato Individual com impressão/PDF via `@media print`, Receita Recorrente MRR e Ranking de Clientes) com exportação `.xlsx` e `.csv` ([docs/RELATORIOS.md](docs/RELATORIOS.md)).
- **Monetização Híbrida (Modelo B):**
  - **Assinatura mensal base** (`Grátis`, `Essencial`, `Profissional`) desbloqueando cadastros sem consumo de créditos, com carência de 5 dias e modo somente leitura em caso de suspensão.
  - **Carteira de créditos extras** (`/empresa/creditos`) dedicada a recursos opcionais como **envio de lembrete de cobrança via WhatsApp** (com prévia, proteção contra duplicidade diária e selo de envio na parcela).
- **Backoffice Multi-Tenant:** gestão de empresas, planos, validade/renovação (`+30 dias` / `+12 meses`), indicador de **MRR estimado**, recarga de créditos extras, relatório CSV e acesso direto ao painel da empresa (exclusivo do super-admin).
- **Segurança endurecida (SEC-01 / SEC-02 / SEC-03):** escrita direta bloqueada em tabelas críticas no AppSync, auto-cadastro travado no plano Grátis no frontend e no servidor, e **AWS Lambdas** com validação JWT Cognito e débito condicional atômico no DynamoDB.

---

## Como Rodar

Pré-requisitos: **Node.js 18+**.

```bash
npm install       # instala dependências
npm run dev       # desenvolvimento em http://localhost:5173
```

Build de produção (com Service Worker / PWA):

```bash
npm run build     # tsc -b && vite build -> gera dist/
npm run preview   # serve o build localmente
```

Validação de qualidade e tipos:

```bash
npm test                                  # suíte Vitest (domínio, DB, Lambdas, UI e integração)
npm run lint                              # tsc --noEmit (frontend)
npx tsc -p amplify/tsconfig.json --noEmit # verificação de tipos do backend Amplify Gen 2
```

---

## Estrutura do Projeto

```text
amplify/
  auth/                    Cognito + Google OAuth + grupo "admin"
  data/                    Schema AppSync/DynamoDB, GSIs, regras de autorização e Custom Mutations
  functions/
    seguranca-tenant/      Lambda SEC-01/02 (auto-cadastro Grátis, débito atômico, usuários)
    enviar-whatsapp/       Lambda SEC-03 (JWT Cognito, Meta Cloud API, débito condicional atômico)
  backend.ts               Wire-up CDK com princípio do menor privilégio por tabela
public/
  sw-notifications.js      Handler de notificationclick importado pelo Service Worker PWA
src/
  aws/                     Auth Cognito, adapters (Amplify / DynamoDB Local), sync, empresas e usuários
  components/              Header, SinoNotificacoes, BannerAssinatura, SeloSaldo, Modais, Formulários
  db/                      Dexie/IndexedDB v4, contexto multi-tenant, repo e loteRepo
  domain/                  Regras puras (datas, dinheiro, parcelas, planos, créditos, WhatsApp, lote)
  pages/                   Telas da empresa, Backoffice, ExtratoCreditos, CadastroLote, CriarConta
  services/                Notificações nativas e disparo de lembretes WhatsApp
  styles/                  CSS modular com tokens do tema verde-esmeralda
tests/                     Suíte Vitest (46 arquivos / 207 testes)
docs/                      Documentação técnica completa
```

---

## Simulação da Nuvem (Docker — sem conta AWS)

Para testar multi-tenant, Backoffice e sync localmente sem AWS/Google (ver [DESIGN_SIMULACAO.md](DESIGN_SIMULACAO.md)):

```bash
npm run sim:up        # sobe DynamoDB Local (8001) + Admin UI (8002)
npm run sim:tabelas   # cria as tabelas com GSIs
npm run sim:seed      # (opcional) popula dados de exemplo
npm run dev           # abre o app em modo simulação
```

## Modos de Operação

| Cenário | `VITE_CLOUD_MODE` | `VITE_AUTH_MODE` |
|---|---|---|
| Offline puro | `off` | `off` |
| Simulação local (Docker) | `local` | `dev` |
| Produção real (AWS Amplify) | `amplify` | `cognito` |

---

## Índice de Documentação Técnica

- [GEMINI.md](GEMINI.md) — **Documentação técnica centralizada** (arquitetura, regras de negócio, segurança, convenções e comandos em um único arquivo)
- [AWS_SETUP.md](AWS_SETUP.md) — Provisionamento AWS Amplify Gen 2, Google OAuth, grupo `admin` e variáveis da Lambda WhatsApp
- [docs/ARQUITETURA_BACKEND.md](docs/ARQUITETURA_BACKEND.md) — Multi-tenant, autorização AppSync, Lambdas seguras, GSIs, sync e Modelo B
- [docs/ANALISE_ESTRUTURAL_E_SEGURANCA.md](docs/ANALISE_ESTRUTURAL_E_SEGURANCA.md) — Auditoria estrutural, avaliação de segurança e mitigação SEC-01/02/03
- [docs/COMPONENTES_UI.md](docs/COMPONENTES_UI.md) — Referência de modais, popovers, notificações, formulários e banners
- [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) — Paleta verde-esmeralda, tipografia, ícones SVG e tokens CSS
- [docs/CADASTRO_EM_LOTE.md](docs/CADASTRO_EM_LOTE.md) — Especificação das planilhas, validações e relatório de lote
- [docs/RELATORIOS.md](docs/RELATORIOS.md) — Central de Relatórios financeiros, de carteira, exportação e impressão PDF
- [docs/TESTES_FRONTEND.md](docs/TESTES_FRONTEND.md) — Convenções de testes (Vitest, jsdom, Testing Library e Lambdas)
