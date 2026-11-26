import '@testing-library/jest-dom/vitest'
import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'

// Limpa o DOM montado pelo Testing Library entre cada teste de UI.
// Como testes de domínio continuam rodando em ambiente 'node', checamos
// a existência de `document` antes de chamar `cleanup`.
afterEach(() => {
  if (typeof document !== 'undefined') {
    cleanup()
  }
})
