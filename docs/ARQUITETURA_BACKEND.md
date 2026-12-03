# Arquitetura de Backend, Nuvem e Sincronização

Documentação técnica da camada de dados, nuvem AWS (Amplify Gen 2) e sincronização offline-first do **Controle de Clientes**.

---

## 1. Isolamento Multi-Tenant e Autorização

Cada entidade de negócio (`Cliente`, `Divida`, `Parcela`, `Pagamento`, `Recarga`, `ConsumoCredito`, `UsuarioAutorizado`) pertence estritamente a uma `Empresa` via `empresaId`.

- **Schema Amplify ([amplify/data/resource.ts](../amplify/data/resource.ts)):**
  - Grupo Cognito `admin` (super-admin / backoffice) possui acesso total.
  - Usuários autenticados acessam dados filtrados por `empresaId`; entidades imutáveis de auditoria (`Pagamento`, `ConsumoCredito`, `Recarga`) restringem operações de escrita não-admin a `read` e `create` (sem `update`/`delete`).
- **Camada de Sync ([src/aws/sync.ts](../src/aws/sync.ts)):**
  - Tanto o push quanto o pull operam estritamente no `empresaId` ativo (`obterEmpresaAtivaId()`).
  - Defesa em profundidade: `mesclarLocal()` ignora qualquer registro remoto cujo `empresaId` difira do tenant ativo.
- **Repositório local ([src/db/repo.ts](../src/db/repo.ts)):**
  - Leituras e mutações (`obterCliente`, `atualizarCliente`, `criarDivida`, `baixarParcela`, `baixarDividaInteira`, `editarDivida`, listagens) validam pertencimento ao `empresaId` ativo.
- **Logout seguro ([src/aws/auth.tsx](../src/aws/auth.tsx)):**
  - Ao chamar `sair()`, cancela qualquer sync agendado, limpa `empresaAtivaId` e executa `limparDadosLocais()` ([src/db/db.ts](../src/db/db.ts)), apagando todas as tabelas do IndexedDB para evitar vazamento entre contas no mesmo dispositivo.
- **Modo offline puro ([src/db/tenant.ts](../src/db/tenant.ts)):**
  - Quando `VITE_AUTH_MODE=off` e `VITE_CLOUD_MODE=off`, `garantirEmpresaOffline()` inicializa automaticamente o tenant local `offline-local` no Dexie.

---

## 2. Índices Secundários (GSIs)

Para evitar *Full Table Scans* no DynamoDB à medida que a base cresce, tanto [amplify/data/resource.ts](../amplify/data/resource.ts) quanto [scripts/criar-tabelas.mjs](../scripts/criar-tabelas.mjs) definem índices secundários:

| Entidade | Índice / Chave | Uso principal |
|---|---|---|
| `Cliente`, `Divida`, `Parcela`, `Pagamento` | `empresaId` (`empresaId-index`) | Pull multi-tenant no sync |
| `Recarga`, `ConsumoCredito` | `empresaId` + sort key `criadoEm` (`empresaId-index`) | Relatórios por período e auditoria |
| `UsuarioAutorizado` | `email` (`email-index`) e `empresaId` (`empresaId-index`) | Login restrito e gestão de equipe |
| `Empresa` | Chave primária `id` (`get` / `GetCommand`) | Consulta direta por `obterEmpresa(id)` |

No [DynamoLocalAdapter](../src/aws/adapters/dynamoLocalAdapter.ts), consultas com `empresaId` usam `QueryCommand` no GSI `empresaId-index` (com fallback transparente para `ScanCommand` filtrado caso uma instância Docker antiga ainda não tenha sido recriada).

---

## 3. Fluxo de Sincronização (`src/aws/sync.ts`)

```mermaid
flowchart LR
  M["Mutação local (Dexie)"] --> D["agendarSync (debounce 2s)"]
  D --> P1["1. pushDelecoes (tombstones)"]
  P1 --> P2["2. pushConsumos + Reconciliar Saldo"]
  P2 --> P3["3. pushClientes / Dividas / Parcelas / Pagamentos"]
  P3 --> P4["4. pullTudo (por empresaId, LWW)"]
```

### 3.1 Deleções sincronizadas (fim das "parcelas zumbis")
- Na versão 4 do Dexie ([src/db/db.ts](../src/db/db.ts)), existe a tabela `delecoesPendentes`.
- Ao editar uma dívida (`editarDivida`), as parcelas abertas substituídas são removidas de `db.parcelas` e registradas em `db.delecoesPendentes` na mesma transação.
- No sync, `pushDelecoes()` executa `adapter.deletarParcela(id)` antes do pull. Se alguma deleção falhar (ex.: perda de rede), o registro permanece na fila e `pullTudo()` ignora aquela parcela remota, impedindo que ela ressuscite.

### 3.2 Reconciliação de saldo de créditos por delta
- Cadastrar um cliente debita `1` crédito localmente e grava um registro imutável em `db.consumos` (`syncStatus: 'local'`).
- No sync, `pushConsumosEReconciliarSaldo()`:
  1. Envia cada `ConsumoCredito` pendente e acumula `creditosEnviados`.
  2. Busca a `Empresa` mais recente na nuvem via `adapter.obterEmpresa(empresaId)`.
  3. Se `creditosEnviados > 0`, decrementa apenas o delta (`Math.max(0, remoto - creditosEnviados)`) e persiste na nuvem.
  4. Atualiza `db.empresas` local com o saldo reconciliado (descontando eventuais consumos que ainda não subiram por erro).
- **Resultado:** recargas feitas no backoffice nunca são sobrescritas por pushes offline e aparecem no aplicativo na primeira sincronização.

### 3.3 Resiliência e idempotência
- Cada item do push é tratado individualmente (`try/catch`): uma falha pontual registra `ultimoErro` mas não interrompe os demais itens nem impede o pull.
- No [AmplifyAdapter](../src/aws/adapters/amplifyAdapter.ts), **todas** as respostas de `create`, `update`, `delete`, `get` e `list` validam `res.errors` (nunca há perda silenciosa). Entidades imutáveis (`Pagamento`, `Recarga`, `ConsumoCredito`) e `deletarParcela` tratam `ConditionalCheckFailed` como idempotente.
- `buscarUsuarioPorEmail` percorre todas as páginas (`nextToken`) até localizar o usuário.

---

## 4. Consistência no Cadastro de Empresa

Em [src/aws/empresas.ts](../src/aws/empresas.ts):
- `criarEmpresaComRecarga()` valida nome, e-mail e pacote antes de escrever na nuvem.
- Caso a criação do usuário administrador ou da recarga inicial falhe após salvar a empresa, executa **compensação (rollback)** removendo o usuário (se criado) e a empresa, evitando registros órfãos.
- `recarregarCreditos()` valida quantidade inteira positiva e usa `obterEmpresa(id)` em vez de listar todas as empresas.

---

## 5. Acesso ao Painel da Empresa pelo Backoffice (Exclusivo Super-Admin)

Em [src/aws/auth.tsx](../src/aws/auth.tsx), exclusivamente para a conta mestre `higovale@gmail.com` (`EMAIL_ADMIN_MESTRE`):

- `entrarNoPainelEmpresa(empresaId, nomeEmpresa)`: limpa o IndexedDB local (`limparDadosLocais`), define `empresaId` ativo, sincroniza a empresa/dados da nuvem e alterna `situacao` para `'autorizado'` com papel `'admin_empresa'`, mantendo `ehSuperAdmin = true` e `empresaSimulada` salva em `sessionStorage`.
- `voltarParaBackoffice()`: envia pendências locais (best-effort), limpa `sessionStorage` e o IndexedDB local (`limparDadosLocais`), e retorna `situacao` para `'super_admin'`.
- Qualquer outra conta que tentar invocar esses métodos recebe erro de autorização e não visualiza os botões correspondentes em `Backoffice` ou `Header`.

---

## 6. Dívidas com Mensalidade Recorrente

O modelo `Divida` (em [src/db/types.ts](../src/db/types.ts), [src/aws/adapters/types.ts](../src/aws/adapters/types.ts) e [amplify/data/resource.ts](../amplify/data/resource.ts)) possui o campo opcional `recorrente?: boolean` (compatível com registros legados):

- **Criação (`criarDivida`):** salva `recorrente: true`, `valorTotal` com o valor mensal e gera a primeira mensalidade (`#1`) na data de vencimento escolhida.
- **Baixa de mensalidade (`baixarParcela`):** ao quitar uma parcela de dívida recorrente ativa sem outra parcela em aberto, calcula automaticamente o mês seguinte via `gerarProximaParcelaRecorrente` ([src/domain/parcelas.ts](../src/domain/parcelas.ts)) respeitando `diaVencimento` (ou último dia do mês quando inexistente) e mantém `divida.status = 'ativa'`.
- **Encerramento (`baixarDividaInteira`):** quita as mensalidades em aberto e marca `divida.status = 'quitada'`, interrompendo novas gerações automáticas.

---

## 7. Monetização Híbrida (Modelo B — US-01 a US-04)

- **Assinatura mensal base ([src/domain/planos.ts](../src/domain/planos.ts)):** `Empresa` inclui `plano` (`gratis | essencial | profissional`), `statusAssinatura` (`ativa | carencia | suspensa`), `assinaturaValidaAte` e `valorMensal`. Empresas legadas sem `plano` gravado são tratadas como `essencial` ativa.
- **Desbloqueio de cadastros (`criarCliente`, `criarDivida`, `loteRepo`, `autorizarUsuario`):** cadastrar clientes não debita mais créditos — apenas respeita os limites do plano e bloqueia criação de novos registros quando `statusAssinatura === 'suspensa'` (modo somente leitura com consulta e baixas liberadas).
- **Gestão no Backoffice ([src/aws/empresas.ts](../src/aws/empresas.ts)):** `atualizarAssinaturaEmpresa` e `renovarAssinaturaEmpresa` (+30 dias / +12 meses com registro auditável na tabela `Recarga`) alimentam o indicador de **MRR estimado**.
- **Carteira de créditos extras e WhatsApp ([src/domain/creditos.ts](../src/domain/creditos.ts), [src/services/lembreteWhatsapp.ts](../src/services/lembreteWhatsapp.ts)):** `consumirCreditosServicoExtra` debita créditos atomicamente apenas em recursos opcionais (ex.: `lembrete_whatsapp`). O envio valida telefone, duplicidade diária (`Parcela.ultimoLembreteEm`) e saldo, disparando antes do débito para garantir que falhas de rede/API nunca consumam créditos.
