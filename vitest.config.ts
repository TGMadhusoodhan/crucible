import { defineConfig } from 'vitest/config'
import path from 'path'

export default defineConfig({
  test: {
    globals:     true,
    environment: 'node',
    include:     ['test/unit/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      include:  ['src/lib/**/*.ts', 'src/app/api/**/*.ts'],
      exclude:  ['**/*.d.ts'],
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
