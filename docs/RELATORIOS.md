# Central de Relatórios (`/relatorios`)

Documentação técnica da Central de Relatórios financeiros e de carteira do **Controle de Clientes**.

---

## 1. Visão Geral e Regras de Acesso

- **Rota:** `/relatorios` (`src/pages/Relatorios.tsx`), com acesso rápido no `Header` (ícone + rótulo) e no menu da tela `Inicio`.
- **Liberação por plano:** recurso de leitura liberado para **todos os planos** (`Grátis`, `Essencial` e `Profissional`), inclusive quando a assinatura está **suspensa** (modo somente leitura).
- **Offline-first & Multi-tenant:** todos os relatórios são calculados diretamente sobre os dados locais do Dexie (`carregarBaseRelatorios()` em `src/db/repo.ts`), filtrados estritamente pelo `empresaId` ativo — funcionam 100% offline.

---

## 2. Arquitetura

| Arquivo | Responsabilidade |
|---|---|
| `src/domain/relatorios.ts` | Motor puro de cálculos em centavos inteiros (`reaisToCentavos`/`centavosToReais`), zero dependência de React/Dexie/AWS. |
| `src/domain/exportacaoRelatorios.ts` | Exportação `.csv` (UTF-8 BOM + separador `;`) e `.xlsx` reutilizando o *lazy chunk* de `xlsx` (`await import('xlsx')`). |
| `src/pages/Relatorios.tsx` | Página central com abas sincronizadas via query string (`?aba=...&clienteId=...`) e `Toast`. |
| `src/components/relatorios/*.tsx` | 6 módulos de relatório + `BotoesExportacao`. |
| `src/styles/relatorios.css` | Estilos responsivos alinhados a `tokens.css` e folha `@media print` dedicada ao Extrato Individual. |

---

## 3. Relatórios Disponíveis

1. **Inadimplência por Faixa de Atraso (Aging)** (`?aba=inadimplencia`):
   - Agrupa parcelas abertas vencidas em `1–15 dias`, `16–30 dias`, `31–60 dias` e `+60 dias`.
   - Exibe total vencido, taxa de inadimplência sobre a carteira aberta, clientes inadimplentes, atraso médio e indicador de último lembrete WhatsApp.
2. **Previsão de Recebimentos (Contas a Receber)** (`?aba=previsao`):
   - Atalhos de `7`, `15`, `30` e `90` dias ou período personalizado.
   - Separa dívidas parceladas de mensalidades recorrentes (projetando ciclos futuros de contratos recorrentes ativos dentro do horizonte).
3. **Recebimentos Realizados (Caixa do Período)** (`?aba=caixa`):
   - Consolida registros de `Pagamento` com atalhos `Hoje`, `Mês atual`, `Mês anterior` e `Últimos 30 dias`.
   - Classifica cada baixa em **No prazo** ou **Com atraso (Xd)** em relação ao vencimento original da parcela.
4. **Extrato Individual do Cliente (Impressão / PDF)** (`?aba=extrato&clienteId=<id>`):
   - Acessível pela aba da Central de Relatórios e pelo botão **Extrato / PDF** diretamente na `PaginaCliente`.
   - Exibe resumo conciliado (`Lançado = Pago + Em aberto`), detalhamento por dívida/parcela e histórico de pagamentos.
   - Botão **Imprimir / PDF** (`window.print()`) aplica `@media print` ocultando cabeçalho/controles e exibindo timbre limpo da empresa pronto para salvar PDF e enviar no WhatsApp.
5. **Receita Recorrente (MRR do Cliente)** (`?aba=recorrencia`):
   - Consolida contratos com `Divida.recorrente === true`: MRR ativo, ticket médio mensal, contratos ativos (em dia vs em atraso), encerrados no mês e percentual de adimplência.
6. **Ranking de Clientes (Bons Pagadores vs. Risco)** (`?aba=ranking`):
   - Classifica clientes em **Bom Pagador**, **Atenção** ou **Risco** com base na pontualidade e atrasos atuais.
   - Filtros por classificação e ordenação dinâmica (volume pago, pontualidade, valor vencido ou nome).
