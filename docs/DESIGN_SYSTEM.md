# Design System e Organização de Estilos

## Estrutura de folhas de estilo

O arquivo de entrada `src/styles.css` importa os módulos em ordem determinística:

1. **`src/styles/tokens.css`** — variáveis `:root` de cor, raio de borda e sombra.
2. **`src/styles/base.css`** — reset básico, tipografia do sistema, alinhamento de `.icone-svg` e utilitário `.mobile-only`.
3. **`src/styles/layout.css`** — cabeçalho responsivo (`.app-header`), container principal (`.container`, `max-width: 720px`), grid de menu, cabeçalhos de cards (`.card-cabecalho`, `.resumo-metricas`, `.acoes-topo`) e linhas com ícone (`.detalhe-linha`, `.item-linha-icone`).
4. **`src/styles/componentes.css`** — cards e avisos (`.card-aviso-sucesso`, `.card-aviso-erro`, `.card-aviso-info`), formulários, botões (`.btn`, variantes e `.btn-compacto`), badges, listas, parcelas, modais, toast, indicadores de status/saldo e popovers.

## Tokens principais (`tokens.css`)

| Token | Valor | Uso |
|---|---|---|
| `--primaria` / `--primaria-hover` | `#047857` / `#065f46` | Cor principal verde esmeralda, cabeçalho, botões primários e foco |
| `--primaria-suave` / `--primaria-borda` | `#ecfdf5` / `#a7f3d0` | Fundos suaves, destaque de ícones de menu e seleções |
| `--verde` / `--verde-bg` | `#059669` / `#ecfdf5` | Quitada, sucesso, baixa e recarga |
| `--amarelo` / `--amarelo-bg` | `#b45309` / `#fffbeb` | Parcelas a vencer |
| `--vermelho` / `--vermelho-bg` | `#dc2626` / `#fef2f2` | Vencida, erro, ação destrutiva, saldo baixo |
| `--texto` / `--cinza-texto` | `#0f172a` / `#64748b` | Texto primário e secundário (escala Slate) |
| `--cinza-borda` / `--cinza-bg` | `#e2e8f0` / `#f4f7f6` | Bordas sutis e fundo de página clean |
| `--radius` / `--radius-sm` | `16px` / `10px` | Arredondamento moderno de cards, modais, inputs e botões |

## Catálogo de ícones SVG (`src/components/Icones.tsx`)

Todos os controles de interface utilizam `<Icone nome="..." />` em vez de emojis, garantindo renderização idêntica entre Windows, Android e iOS.

- **Props:** `nome: NomeIcone`, `size?: number` (padrão `18`), `label?: string`, `className?: string`.
- **Acessibilidade:**
  - Sem `label` → `aria-hidden="true"` (ícone decorativo ao lado de texto).
  - Com `label` → `role="img"` e `aria-label={label}` (ícone informativo isolado).
- **Ícones disponíveis:** `adicionar`, `buscar`, `lista`, `usuarios`, `usuario`, `editar`, `telefone`, `whatsapp`, `mensagem`, `documento`, `endereco`, `credito`, `cadeado`, `relatorio`, `download`, `alerta`, `sucesso`, `voltar`, `avancar`, `entrar`, `upload`, `planilha`.
