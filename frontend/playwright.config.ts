import { defineConfig } from '@playwright/test';

// E2E runs against the stack at E2E_BASE_URL (default http://127.0.0.1:8080, the
// Compose port). E2E_STACK=local (default) starts the same uvicorn command locally
// when Docker is not available on the host; E2E_STACK=external expects the Compose stack.
export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  globalTeardown: './e2e/global-teardown.ts',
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
