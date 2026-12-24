import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/preparar-electron.ts',
  timeout: 30_000,
  // En el CI, un reintento: lo que solo pasa a la segunda sale como «flaky» en el resumen.
  retries: process.env.CI ? 1 : 0,
  use: { trace: process.env.CI ? 'retain-on-failure' : 'off' },
  reporter: 'list'
})
