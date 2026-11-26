import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

// Testes unitários (regras de negócio puras) e integração (DynamoDB Local)
// rodam em Node (tests/*.test.ts).
// Testes unitários de componentes e páginas React rodam em jsdom
// (tests/components/** e tests/pages/**).
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'node',
    environmentMatchGlobs: [
      ['tests/components/**', 'jsdom'],
      ['tests/pages/**', 'jsdom'],
    ],
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
    globals: true,
  },
})
