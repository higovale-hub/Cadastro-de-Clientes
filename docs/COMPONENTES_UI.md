# Componentes de UI

Referência dos componentes reutilizáveis de `src/components/`.

---

## Modais

O aplicativo **não utiliza** diálogos nativos (`window.confirm`, `window.prompt`, `window.alert`). Toda confirmação ou entrada modal deve usar os componentes abaixo.

### `ModalConfirmacao` (`src/components/ModalConfirmacao.tsx`)

Modal acessível com `role="dialog"`, `aria-modal="true"`, suporte a `Escape`, clique fora no overlay e bloqueio durante carregamento.

- **`titulo?`**: cabeçalho do modal (vinculado via `aria-labelledby`).
- **`mensagem`**: texto explicativo (vinculado via `aria-describedby`).
- **`variante?`**: `'primario'` (padrão), `'perigo'` (ações destrutivas, como remover acesso) ou `'sucesso'` (quitação/baixa total).
- **`carregando?`**: desabilita os botões e bloqueia fechamento acidental enquanto uma ação assíncrona está em andamento.

**Quando usar:**
- Confirmação de saída para apps externos (`PaginaCliente`).
- Quitação integral de dívida (`PaginaCliente`, `variante="sucesso"`).
- Remoção de acesso de usuário (`UsuariosEmpresa`, `variante="perigo"`).

### `ModalRecarga` (`src/components/ModalRecarga.tsx`)

Modal de entrada numérica para recarga de créditos no Backoffice:

- Atalhos rápidos (`+50`, `+100`, `+500`).
- Validação inline para números inteiros positivos.
- Prévia automática do valor equivalente em reais (`precoPorCredito`).
- Fechamento via botão Cancelar, clique no overlay ou tecla `Escape` (respeitando `carregando`).

---

## Navegação e Popovers

### `PopoverInfo` (`src/components/PopoverInfo.tsx`)

Substitui tooltips puramente CSS (`:hover`), garantindo funcionamento previsível em telas sensíveis ao toque e por teclado:

- Botão gatilho com `aria-expanded` e `aria-controls` apontando para o painel (`role="region"`).
- Abre/fecha ao clicar ou tocar no gatilho.
- Fecha automaticamente ao clicar fora (`pointerdown`) ou pressionar `Escape`.
- Limita largura máxima a `calc(100vw - 24px)` para nunca vazar da tela em smartphones.

Usado por `SeloSaldo`, `StatusConexao` e `StatusSync` (onde a ação "Sincronizar agora" fica dentro do painel para não conflitar toque de inspeção com disparo de sincronização).

### `Header` (`src/components/Header.tsx`)

Barra fixa superior dividida em `.header-esquerda` (botão voltar + título) e `.header-acoes` (saldo, status e sair):

- O `<h1>` possui `min-width: 0` com truncamento por reticências (`text-overflow: ellipsis`) e atributo `title` com o texto completo.
- Em telas `<= 480px`: o botão voltar compacta para apenas a seta (`←`), e o selo de status compacta para o indicador colorido, mantendo o popover completo acessível ao toque e evitando scroll horizontal.
- **Faixa de retorno ao Backoffice (`.barra-super-admin`):** renderizada exclusivamente para a conta `higovale@gmail.com` (`ehSuperAdmin && empresaSimulada`) quando ela entra no painel de uma empresa a partir do Backoffice, exibindo o nome da empresa atual e o botão **Voltar ao Backoffice**.

---

## Formulários

### `FormularioDivida` (`src/components/FormularioDivida.tsx`)

Componente compartilhado entre `NovaDivida` e `EditarDivida` (seguindo o mesmo padrão de `FormularioCliente`):

- **Máscara monetária BRL:** aplica `mascararMoedaBRL` progressivamente no campo de valor e converte via `parseMoedaBRL`.
- **Validação explícita (`src/domain/validacoesDivida.ts`):** valida cada campo ao perder foco (`onBlur`) e todos os campos ao submeter, exibindo mensagens de erro com `role="alert"` e `aria-invalid`.
- **Diferenças entre modos:**
  - `modo="criacao"`: exige número de parcelas `>= 1` e valor total `> 0`; gera prévia numerada a partir de `#1`.
  - `modo="edicao"`: aceita `0` parcelas (para quitar o restante sem gerar novas parcelas) e numera as novas parcelas abertas a partir de `numeroInicialParcela` (`maiorNumeroPago + 1`), preservando o histórico de parcelas pagas.
