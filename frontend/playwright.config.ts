import { defineConfig } from '@playwright/test';

// E2E runs against the stack at E2E_BASE_URL (default http://127.0.0.1:8080, the
// Compose port). With E2E_STACK=local (default) the global setup starts the same
// uvicorn command locally when Docker is not available on the execution host.
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:8080',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
