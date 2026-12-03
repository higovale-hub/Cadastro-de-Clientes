# Cadastro de Clientes em Lote

Recurso disponível para **todos os usuários do painel da empresa** na rota `/clientes/lote` (menu inicial → **Cadastro em lote**).

---

## 1. Formatos suportados

- **Download do modelo:**
  - **Excel (`.xlsx`)** — inclui aba `Clientes` (cabeçalho pronto) e aba `Instrucoes` (guia de preenchimento).
  - **CSV (`.csv`)** — UTF-8 com BOM e separador `;` (abre direto com acentos no Excel em português).
  - **OpenDocument (`.ods`)** — compatível com LibreOffice Calc e Google Sheets (também com aba `Instrucoes`).
- **Upload / Importação:** aceita `.xlsx`, `.xls`, `.ods` e `.csv`.

---

## 2. Estrutura do cabeçalho

### Colunas de Cliente

| Coluna | Obrigatório | Formato esperado |
|---|---|---|
| `nome_completo` | **Sim** | Texto não vazio |
| `telefone` | **Sim** | Telefone brasileiro com DDD (10 ou 11 dígitos, com ou sem máscara) |
| `documento` | Não | CPF (11 dígitos) ou CNPJ (14 dígitos) válido |
| `email` | Não | E-mail válido |
| `endereco` | Não | Texto livre |

### Colunas de Dívidas (extensível para N dívidas)

Para cada dívida `N` (`1`, `2`, `3`, ...), adicione um bloco de colunas seguindo exatamente o padrão `divida_{N}_*`:

| Coluna | Obrigatório (quando a dívida `N` for usada) | Formato esperado |
|---|---|---|
| `divida_{N}_descricao` | Não | Texto livre (ex.: `Compra loja`) |
| `divida_{N}_valor_total` | **Sim** | Número positivo (`150,00`, `1.250,50`, `R$ 150,00` ou `150.00`) |
| `divida_{N}_numero_parcelas` | **Sim** | Inteiro `>= 1` |
| `divida_{N}_dia_vencimento` | **Sim** | Inteiro entre `1` e `31` |
| `divida_{N}_primeira_data` | **Sim** | `DD/MM/AAAA`, `AAAA-MM-DD` ou célula formatada como data na planilha |

- O modelo já vem com `divida_1_*` e `divida_2_*`. Para cadastrar 3 ou mais dívidas na mesma linha, basta criar novas colunas `divida_3_descricao`, `divida_3_valor_total`, `divida_3_numero_parcelas`, `divida_3_dia_vencimento`, `divida_3_primeira_data`, e assim por diante.
- Se todas as colunas de uma dívida estiverem em branco na linha, aquela dívida é ignorada (clientes sem dívida são cadastrados normalmente).

---

## 3. Categorias de erro tratadas

1. **Erro de conexão (`conexao`):** detectado quando o modo nuvem está ativo e o dispositivo está sem internet antes da importação, ou quando ocorre falha de rede durante a sincronização pós-lote.
2. **Erro de formato de arquivo (`formato_arquivo`):** extensão não suportada, arquivo vazio, arquivo corrompido/ilegível ou planilha sem linhas preenchidas.
3. **Erro de formato de cabeçalho (`formato_cabecalho`):** cabeçalho vazio, colunas obrigatórias ausentes (`nome_completo`, `telefone`), colunas duplicadas, colunas desconhecidas ou grupo `divida_{N}_*` incompleto.
4. **Erro de formato de conteúdo (`formato_conteudo`):** validado linha por linha (CPF/CNPJ, e-mail, telefone, valores, parcelas, dia de vencimento, datas). Linhas inválidas são listadas no relatório final com o número exato da linha e o motivo, sem impedir o cadastro das linhas válidas.
5. **Restrição de plano / assinatura (`saldo_insuficiente` / `formato_conteudo`):** no Modelo B, o cadastro em lote está disponível nos planos **Essencial** e **Profissional** e **não consome créditos extras**. Empresas no plano **Grátis** ou com assinatura **suspensa** recebem bloqueio explicativo antes de importar.

---

## 4. Relatório final

Ao concluir o processamento, a tela apresenta:
- Totalizadores: linhas lidas, clientes cadastrados, dívidas vinculadas e linhas com erro.
- Lista de **sucessos** com link direto para a página de cada cliente criado.
- Lista de **linhas com erro** (número da linha na planilha, identificação, categoria e motivos) + botão **Exportar erros (CSV)** para correção e reenvio.
