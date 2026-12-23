import { defineConfig } from '@playwright/test';

// E2E runs against the stack at E2E_BASE_URL (default http://localhost:8080, the Compose
// port bound to 127.0.0.1). `localhost` instead of `127.0.0.1` because WebAuthn passkeys
// need a domain RP ID (Chromium rejects IP addresses). E2E_STACK=local (default) starts the
// same uvicorn command locally when Docker is not available; E2E_STACK=external expects Compose.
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
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:8080',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
});
