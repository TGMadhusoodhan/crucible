import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir:   './test/e2e',
  testMatch: '**/*.e2e-spec.ts',
  timeout:   30_000,
  use: {
    baseURL:       process.env.BASE_URL ?? 'http://localhost:3000',
    extraHTTPHeaders: { 'Content-Type': 'application/json' },
  },
  // Sequential — these tests share in-memory session state
  workers: 1,
})
