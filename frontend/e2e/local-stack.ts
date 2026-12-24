/**
 * Local stack runner: the SAME uvicorn command as the Dockerfile CMD, started on the
 * build host when Docker is not available. It serves the built SPA (frontend/dist) and
 * the API on E2E_BASE_URL (default http://127.0.0.1:8080) with a fresh SQLCipher file
 * under a temp directory. State is kept in a JSON file so Playwright workers (separate
 * processes) can reset/stop the stack started by the global setup. The base URL defaults
 * to http://localhost:8080 (not 127.0.0.1): WebAuthn requires a domain RP ID and Chromium
 * only exempts `localhost` from being a registrable domain.
 *
 *   E2E_STACK=external  -> assume the Compose stack is already up at E2E_BASE_URL
 *   E2E_STACK=local     -> (default) manage the process from here
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const E2E_DB_KEY = 'e2e0'.repeat(16); // 64 hex chars — test-only, never a real key
export const E2E_SETUP_SECRET = 'e2e-setup-secret';
export const OWNER_PASSWORD = 'correct horse battery staple';

const frontendDir = fileURLToPath(new URL('..', import.meta.url));
const backendDir = path.resolve(frontendDir, '..', 'backend');
export const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:8080';

const stateDir = path.join(frontendDir, 'node_modules', '.cache', 'between-sessions-e2e');
const stateFile = path.join(stateDir, 'stack.json');
const dataDir = path.join(stateDir, 'data');
const dbFile = path.join(dataDir, 'between-sessions-e2e.db');
/** Kept-audio files land here (STT_PROVIDER=fake, so no provider is ever called by e2e). */
export const audioDir = path.join(dataDir, 'audio');

export const stackMode = process.env.E2E_STACK ?? 'local';

interface StackState {
  pid: number;
  dbFile: string;
}

function portOf(url: string): number {
  return Number(new URL(url).port || 80);
}

function hostOf(url: string): string {
  return new URL(url).hostname;
}

export function stackEnv(fresh: boolean): NodeJS.ProcessEnv {
  if (fresh && existsSync(dbFile)) rmSync(dbFile, { force: true });
  for (const suffix of ['-wal', '-shm']) {
    const f = dbFile + suffix;
    if (fresh && existsSync(f)) rmSync(f, { force: true });
  }
  if (fresh && existsSync(audioDir)) rmSync(audioDir, { recursive: true, force: true });
  return {
    ...process.env,
    ENV: 'development',
    DB_PATH: dbFile,
    DB_KEY: E2E_DB_KEY,
    SETUP_SECRET: E2E_SETUP_SECRET,
    APP_ORIGIN: baseURL,
    RP_ID: hostOf(baseURL),
    STATIC_DIR: path.join(frontendDir, 'dist'),
    // Phase 2: every transcription answers from the canned fake provider (no network, no key).
    STT_PROVIDER: 'fake',
    AUDIO_DIR: audioDir,
    // Phase 4: every AI tap answers from the canned fake LLM (no network, no key); the crisis
    // lexicon still runs on the input, so a seeded crisis note shows the CVV block for real.
    LLM_PROVIDER: 'fake',
  };
}

async function waitForHealth(timeoutMs = 40_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown = null;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseURL}/api/health`);
      if (res.ok) {
        const body = (await res.json()) as { status?: string; db?: string };
        if (body.status === 'ok' && body.db === 'ok') return;
      }
    } catch (err) {
      lastError = err;
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`local stack did not become healthy at ${baseURL}: ${String(lastError)}`);
}

function readState(): StackState | null {
  try {
    return JSON.parse(readFileSync(stateFile, 'utf8')) as StackState;
  } catch {
    return null;
  }
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Kills the uvicorn process started earlier (no-op when it is already gone). */
export function stopLocalStack(): void {
  const state = readState();
  if (!state) return;
  if (isAlive(state.pid)) {
    try {
      process.kill(state.pid, 'SIGTERM');
    } catch {
      /* already gone */
    }
  }
  rmSync(stateFile, { force: true });
}

async function stopLocalStackAndWait(timeoutMs = 10_000): Promise<void> {
  const state = readState();
  stopLocalStack();
  if (!state) return;
  const deadline = Date.now() + timeoutMs;
  while (isAlive(state.pid) && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 100));
  }
  if (isAlive(state.pid)) {
    try {
      process.kill(state.pid, 'SIGKILL');
    } catch {
      /* gone */
    }
  }
}

function spawnUvicorn(): ChildProcess {
  mkdirSync(dataDir, { recursive: true });
  const port = portOf(baseURL);
  const args = [
    'app.main:app',
    '--host',
    '127.0.0.1',
    '--port',
    String(port),
    '--proxy-headers',
    '--forwarded-allow-ips',
    '127.0.0.1',
  ];
  // The venv's uvicorn directly (no `uv run` wrapper): the tracked pid is the server itself.
  const child = spawn(path.join(backendDir, '.venv', 'bin', 'uvicorn'), args, {
    cwd: backendDir,
    env: stackEnv(true),
    stdio: ['ignore', 'inherit', 'inherit'],
    detached: true,
  });
  child.unref();
  return child;
}

/** Starts the stack once (idempotent when it is already healthy). */
export async function ensureLocalStack(): Promise<void> {
  if (stackMode === 'external') return;
  const state = readState();
  if (state && isAlive(state.pid)) {
    await waitForHealth(5_000).catch(() => stopLocalStack());
  }
  mkdirSync(stateDir, { recursive: true });
  await stopLocalStackAndWait();
  const child = spawnUvicorn();
  if (child.pid === undefined) throw new Error('could not spawn uvicorn');
  writeFileSync(stateFile, JSON.stringify({ pid: child.pid, dbFile } satisfies StackState));
  await waitForHealth();
}

/** Fresh database: the app has no owner afterwards (used by auth/full specs). */
export async function resetLocalStack(): Promise<void> {
  if (stackMode === 'external') {
    // Compose stack: recreate the data directory and the container.
    const { execSync } = await import('node:child_process');
    execSync('docker compose down --remove-orphans', { cwd: path.resolve(frontendDir, '..') });
    rmSync(dbFile, { force: true });
    execSync('docker compose up -d --wait', { cwd: path.resolve(frontendDir, '..') });
    await waitForHealth(60_000);
    return;
  }
  await stopLocalStackAndWait();
  const child = spawnUvicorn();
  if (child.pid === undefined) throw new Error('could not spawn uvicorn');
  writeFileSync(stateFile, JSON.stringify({ pid: child.pid, dbFile } satisfies StackState));
  await waitForHealth();
}

/** Resident memory of the running stack process in MiB (stand-in for `docker stats`). */
export function stackRssMiB(): number | null {
  const state = readState();
  if (!state) return null;
  try {
    const status = readFileSync(`/proc/${state.pid}/status`, 'utf8');
    const rss = /VmRSS:\s+(\d+) kB/.exec(status)?.[1];
    return rss ? Number(rss) / 1024 : null;
  } catch {
    return null;
  }
}
