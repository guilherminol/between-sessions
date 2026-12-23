// Plan 01-05 wrong-key check: opening the encrypted database with a wrong DB_KEY must make
// /api/health answer 503 and never serve data. Same assertion as
// `docker compose run --rm -e DB_KEY=ffff… app python -c "…"`; runs the backend directly on
// this host. It works on a COPY of the stack's database (never the live file), taken from the
// local e2e runner's directory or from ./data when the Compose stack is used (E2E_STACK=external).
import { copyFileSync, existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const frontendDir = fileURLToPath(new URL('..', import.meta.url));
const repoDir = path.resolve(frontendDir, '..');
const backendDir = path.join(repoDir, 'backend');

// Same locations as e2e/local-stack.ts (local runner) and docker-compose.yml (./data volume).
const localDbPath = path.join(
  frontendDir,
  'node_modules',
  '.cache',
  'between-sessions-e2e',
  'data',
  'between-sessions-e2e.db',
);
const composeDbPath = path.join(repoDir, 'data', 'between-sessions.db');
const source =
  process.env.E2E_STACK === 'external' || !existsSync(localDbPath) ? composeDbPath : localDbPath;
if (!existsSync(source)) {
  console.error(`check-wrong-key: no database at ${source} (run the e2e suite first)`);
  process.exit(1);
}

const copyDir = mkdtempSync(path.join(tmpdir(), 'between-sessions-wrong-key-'));
const dbPath = path.join(copyDir, 'copy.db');
for (const suffix of ['', '-wal', '-shm']) {
  if (existsSync(source + suffix)) copyFileSync(source + suffix, dbPath + suffix);
}

const WRONG_KEY = 'f'.repeat(64);
const code =
  'from fastapi.testclient import TestClient; from app.main import app; ' +
  "r = TestClient(app, raise_server_exceptions=False).get('/api/health'); print(r.status_code, r.json())";
const result = spawnSync('uv', ['run', 'python', '-c', code], {
  cwd: backendDir,
  env: {
    ...process.env,
    ENV: 'development',
    DB_PATH: dbPath,
    DB_KEY: WRONG_KEY,
    SETUP_SECRET: 'check',
    APP_ORIGIN: 'http://localhost:8080',
    RP_ID: 'localhost',
    STATIC_DIR: path.join(frontendDir, 'dist'),
  },
  encoding: 'utf8',
});
const out = `${result.stdout}${result.stderr}`
  .split('\n')
  .filter((line) => /^\d{3} /.test(line))
  .pop();
console.log(`check-wrong-key: ${out ?? '(no output)'}`);
if (result.status !== 0 || !out?.startsWith('503')) process.exit(1);
