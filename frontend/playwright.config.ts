import { defineConfig, devices } from '@playwright/test'

/**
 * End-to-end smoke tests against an already-running application (the packaged image started by
 * `docker compose --profile app up`); nothing here starts a server. The *.e2e.ts name keeps
 * Vitest from discovering these files.
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  forbidOnly: !!process.env.CI,
  // One worker everywhere: the till and accessibility specs share the sample outlet's single seeded till.
  workers: 1,
  // The HTML report carries the accessibility scans' findings (e2e/axe.ts) as attachments.
  reporter: [['line'], ['html', { open: 'never' }]],
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:8090',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
