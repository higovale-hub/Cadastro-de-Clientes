# Design System e Organização de Estilos

## Estrutura de folhas de estilo

O arquivo de entrada `src/styles.css` importa os módulos em ordem determinística:

1. **`src/styles/tokens.css`** — variáveis `:root` de cor, raio de borda e sombra.
2. **`src/styles/base.css`** — reset básico, tipografia do sistema, alinhamento de `.icone-svg` e utilitário `.mobile-only`.
3. **`src/styles/layout.css`** — cabeçalho responsivo (`.app-header`), container principal (`.container`, `max-width: 720px`), grid de menu, cabeçalhos de cards (`.card-cabecalho`, `.resumo-metricas`, `.acoes-topo`) e linhas com ícone (`.detalhe-linha`, `.item-linha-icone`).
4. **`src/styles/componentes.css`** — cards e avisos (`.card-aviso-sucesso`, `.card-aviso-erro`, `.card-aviso-info`), formulários, botões (`.btn`, variantes e `.btn-compacto`), badges, listas, parcelas, modais, toast, indicadores de status/saldo e popovers.
5. **`src/styles/relatorios.css`** — abas, cards de KPI, faixas de aging com `<progress>`, tabelas responsivas e folha `@media print` dedicada ao Extrato Individual do Cliente.

## Tokens principais (`tokens.css`)

| Token | Valor | Uso |
|---|---|---|
| `--floresta` / `--primaria` / `--primaria-clara` | `#04392b` / `#047857` / `#10b981` | Espectro oficial do logo (verde floresta → esmeralda) |
| `--gradiente-marca` | `linear-gradient(135deg, #04392b 0%, #047857 52%, #10b981 100%)` | Cabeçalho, botões primários, destaque de ícones no hover |
| `--gradiente-marca-escuro` | `linear-gradient(135deg, #04392b 0%, #065f46 100%)` | Barra/pílula inferior de feedback (`.toast`) e controles escuros |
| `--gradiente-suave` / `--primaria-borda` | `#ecfdf5 → #d1fae5` / `#a7f3d0` | Fundos suaves, ícones do menu e faixa super-admin |
| `--verde` / `--verde-bg` | `#059669` / `#ecfdf5` | Quitada, sucesso, baixa e recarga |
| `--amarelo` / `--amarelo-bg` | `#b45309` / `#fffbeb` | Parcelas a vencer |
| `--vermelho` / `--vermelho-bg` | `#dc2626` / `#fef2f2` | Vencida, erro, ação destrutiva, saldo baixo |
| `--texto` / `--cinza-texto` | `#0d1f18` / `#52685f` | Neutros grafite-esmeralda (sem subtom azul) |
| `--cinza-borda` / `--cinza-bg` | `#dce5e1` / `#f3f7f5` | Bordas sutis e fundo de página clean |
| `--radius` / `--radius-sm` | `16px` / `10px` | Arredondamento moderno de cards, modais, inputs e botões |

## Marca oficial (`src/components/LogoMarca.tsx` e `public/favicon.svg`)

- Squircle verde-floresta → esmeralda com borda chanfrada de vidro, reflexo superior translúcido e silhueta de cliente fluindo em check branco.
- Usado no `Header`, tela de `Login`, `CriarConta`, `GuardaAcesso`, `public/favicon.svg` e gerado em `public/icon-192.png` / `public/icon-512.png` via `node scripts/gerar-icones.mjs`.

## Catálogo de ícones SVG (`src/components/Icones.tsx`)

Todos os controles de interface utilizam `<Icone nome="..." />` em vez de emojis, garantindo renderização idêntica entre Windows, Android e iOS.

- **Props:** `nome: NomeIcone`, `size?: number` (padrão `18`), `label?: string`, `className?: string`.
- **Acessibilidade:**
  - Sem `label` → `aria-hidden="true"` (ícone decorativo ao lado de texto).
  - Com `label` → `role="img"` e `aria-label={label}` (ícone informativo isolado).
- **Ícones disponíveis:** `adicionar`, `buscar`, `lista`, `usuarios`, `usuario`, `editar`, `telefone`, `whatsapp`, `mensagem`, `documento`, `endereco`, `credito`, `cadeado`, `relatorio`, `download`, `alerta`, `sucesso`, `voltar`, `avancar`, `entrar`, `upload`, `planilha`, `sino`, `imprimir`, `calendario`.
