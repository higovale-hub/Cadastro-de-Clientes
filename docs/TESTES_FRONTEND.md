# Guia de Testes de Front-end

Este projeto usa **Vitest** com dois ambientes configurados em `vitest.config.ts`:

| Pasta / Padrão | Ambiente | Finalidade |
|---|---|---|
| `tests/*.test.ts` | `node` | Regras de negócio puras (`src/domain/*`) e integração com DynamoDB Local |
| `tests/components/**/*.test.tsx` | `jsdom` | Testes unitários de componentes React (`src/components/*`) |
| `tests/pages/**/*.test.tsx` | `jsdom` | Testes unitários de páginas e fluxos de tela (`src/pages/*`) |

## Como rodar

```bash
npm test          # executa toda a suíte uma vez (domínio + UI + integração)
npm run test:watch # modo interativo durante o desenvolvimento
```

## Setup global (`tests/setup.ts`)

- Registra os matchers do `@testing-library/jest-dom/vitest` (ex.: `toBeInTheDocument`, `toHaveAttribute`, `toBeDisabled`).
- Executa `cleanup()` automaticamente após cada teste quando há DOM (`jsdom`), sem afetar testes rodando em `node`.

## Convenções de escrita

1. **Prefira queries acessíveis:** `getByRole`, `getByLabelText`, `getByPlaceholderText`, `getByText`. Evite consultar classes CSS quando houver papel semântico.
2. **Simule interação real do usuário:** use `userEvent.setup()` de `@testing-library/user-event` para cliques, digitação e teclas (`{Escape}`, `{Enter}`).
3. **Rotas:** envolva componentes que usam `useNavigate`/`useParams` com `<MemoryRouter>` do `react-router-dom`.
4. **Mocks de contexto e banco local:**
   - Para `useAuth`: mocke `../../src/aws/auth` com `vi.mock` retornando `situacao`, `ehAdminEmpresa`, `ehSuperAdmin`, `sair`, etc.
   - Para `useLiveQuery` (`dexie-react-hooks`): mocke o hook retornando diretamente o estado desejado para testar renderização síncrona sem depender do IndexedDB.
5. **Temporizadores:** ao testar timeouts (como `Toast` ou debounce de busca), use `vi.useFakeTimers()` no `beforeEach` e `vi.useRealTimers()` no `afterEach`.
