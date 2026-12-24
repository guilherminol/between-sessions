# Between Sessions (Entre Sessões)

> A privacy-first, self-hostable PWA for therapy patients: capture thoughts between sessions by voice or text, keep a living agenda for the next appointment, record what happened after each session, and share a selective, temporary summary with your therapist — without asking them to create an account.

**Status:** Phase 1 (Foundation & Text Capture) implemented on the phase branch: installable PWA with private access (password + passkey), offline text capture over an SQLCipher-encrypted database, self-hosted through Docker Compose. Voice, sessions panel, contained AI and selective sharing arrive in Phases 2–5.

## Why

Notes for therapy end up scattered across chats and loose notes. Between sessions, three things are missing: a consistent dated timeline of what happened since the last appointment, control over the agenda cycle (what was discussed vs. what still needs to come back), and a record of the sessions themselves with connections between episodes.

## What it does (v1)

- **Zero-friction capture** — open on the phone and dump a thought by voice or text in seconds. The raw transcript is always preserved. Leaving the app or locking the screen while recording pauses it safely (the audio so far stays on the phone) and tells you so when you come back.
- **Living agenda** — every note starts as "to bring to session". After the session, triage each item as discussed, rolling to the next one, or closed.
- **Post-session record** — a short guided flow for what was talked about, what resonated and the week's commitments.
- **Connections, tags and pattern radar** — link related notes, mark emotions and triggers in one tap (tags read with a capital first letter; any spelling of a name is the same tag), and see recurring themes over the weeks.
- **Contained AI** — an organizer plus one or two optional reflective questions, only on demand. It never acts as a therapist, never coaches and never interrupts.
- **Selective sharing** — everything is private by default. Share only the notes you choose through a temporary, revocable, read-only link.
- **Sessions panel** — the Sessões tab holds the agenda (`Pauta`) and a dated `Linha do tempo`. Every note is `Para levar` until the session; the note sheet edits title and clean text (the raw transcript never changes), tags emotions and triggers in one tap, plays and erases kept audio (the CSP allows the player's Blob URL through `media-src 'self' blob:`, and a failed load says so instead of a silent player), links notes in both directions with local suggestions and deletes with confirmation. After the appointment, a 3-step skippable flow (triage, what resonated with optional dictation, the week's commitments) closes the session: `‹ Voltar` goes back one step, the stepper jumps to any step and `Fechar` leaves without saving, every answer kept on the way; pending items roll to the next agenda by themselves and the record stays editable on the timeline. The Caderno and the timeline share a search bar (FTS5 inside the encrypted database) and a tag filter.
- **Appearance** — Automático (follows the system), Claro or Escuro, chosen in Ajustes. The dark theme is a warm "Cacau" palette (Sketch 006) with WCAG AA contrast. The `<meta name="color-scheme">` and the CSS `color-scheme` follow the choice (`only light` when Claro is forced), which opts the page out of Chrome's Auto Dark Theme; Samsung Internet's own "force dark mode for web content" can still repaint pages and has to be switched off in that browser's settings.

## Stack

- **Frontend:** React + Vite PWA (TypeScript), installable on iOS and Android. UI in Brazilian Portuguese, structured for future i18n.
- **Backend:** FastAPI (Python).
- **Speech to text:** pluggable `STTProvider` — Groq `whisper-large-v3-turbo` by default, with `openai` and `faster-whisper-local` adapters for self-hosters with more hardware.
- **Hosting:** self-hosted through Docker Compose, designed for a 1 vCPU / 4 GB VPS without GPU.

## Privacy

Private by default. One-click export and deletion. Encryption in transit and at rest. Raw audio is discarded after transcription unless you opt in. Designed with the LGPD (Art. 11, sensitive health data) in mind.

## Repository layout

- `backend/` — FastAPI (Python 3.12) over a single SQLCipher-encrypted SQLite file: access API (Argon2id password, WebAuthn passkeys, opaque sessions), notes API, health, security headers, Alembic migrations, pytest suite.
- `frontend/` — React 19 + Vite 8 PWA (TypeScript): shell, Inbox with offline-first capture (IndexedDB draft and outbox), PT-BR string module, Vitest unit tests, Playwright end-to-end and accessibility tests.
- `Dockerfile`, `docker-compose.yml`, `.env.example`, `deploy/` — the self-hosting package (one service, one volume, published on `127.0.0.1` only) with Caddy and Nginx examples.
- `.planning/` — GSD spec-driven planning: `PROJECT.md`, `REQUIREMENTS.md`, `ROADMAP.md`, `STATE.md`, the technical spike (`.planning/spikes/`) and the approved design sketches (`.planning/sketches/`).

## Development

```bash
# backend (Python 3.12 via uv): tests, lint, types
cd backend && uv sync && uv run pytest -q && uv run ruff check app tests && uv run mypy app

# frontend (Node 24): unit tests, build, end-to-end (starts the stack locally when Docker is absent)
cd frontend && npm ci && npm test
```

The end-to-end suite talks to `http://localhost:8080` by default (`E2E_BASE_URL`); with `E2E_STACK=external` it expects the Compose stack below to be running.

## Self-hosting

Requirements: Docker with the Compose plugin, a hostname whose DNS points to your server, and an HTTPS reverse proxy (Caddy, Nginx or the one you already run). The whole stack is one container limited to 512 MiB and 1 CPU.

1. Clone the repository and enter the directory:

   ```bash
   git clone https://github.com/guilherminol/between-sessions.git
   cd between-sessions
   ```

2. Create your environment file from the example and fill it in:

   ```bash
   cp .env.example .env
   openssl rand -hex 32   # paste as DB_KEY (64 hex chars): the key that encrypts the database
   openssl rand -hex 16   # paste as SETUP_SECRET: needed once to create your access
   ```

   Set `RP_ID` to your hostname (no scheme, no port) and `APP_ORIGIN` to `https://<RP_ID>`. Passkeys are bound to this hostname: choose it once. Keep `.env` and the `data/` directory together — the key in `.env` is required to read the encrypted file.

3. Build and start:

   ```bash
   docker compose up -d --build
   curl -fsS http://127.0.0.1:8080/api/health   # {"status":"ok","db":"ok"}
   ```

4. Add the proxy site block from `deploy/Caddyfile.example` (or `deploy/nginx.conf.example`) pointing at `127.0.0.1:8080` and reload your proxy. Only the proxy reaches the app; the container publishes nothing else.

5. Open `https://<RP_ID>`, create your access with the setup secret and a password (10+ characters), optionally register a passkey with your phone's biometric, then add the app to your home screen.

6. Back up the `data/` directory (the encrypted database) together with `.env`.

7. Update with `git pull && docker compose up -d --build`.

Note on forwarded headers: uvicorn trusts `X-Forwarded-*` only from `127.0.0.1`. With Docker's port publishing the proxy may appear inside the container as the bridge gateway address; if your proxy logs show the app ignoring the forwarded scheme, either switch the service to `network_mode: host` or add the gateway IP to `--forwarded-allow-ips`. Secure cookies do not depend on it (they follow `ENV=production`).

### Transcription providers

Dictation goes through a pluggable `STTProvider` chosen by `STT_PROVIDER` in `.env`; switching providers never needs a code change.

| `STT_PROVIDER` | Image | Model (default) | Price on 2026-12-23 | Data retention |
|---|---|---|---|---|
| `groq` (default) | default | `whisper-large-v3-turbo` | $0.04 per hour of audio | Inference data is not retained by default, but request inputs/outputs may be logged for up to 30 days for reliability and abuse monitoring **unless you enable Zero Data Retention** in [Data Controls](https://console.groq.com/settings/data-controls) (audio transcriptions are ZDR-eligible; ZDR disables batch and fine-tuning, which this app never uses). |
| `openai` | default | `whisper-1` (override with `OPENAI_STT_MODEL`) | $0.006 per minute | `/v1/audio/transcriptions` keeps no abuse-monitoring logs and no application state; API data is not used for training. |
| `faster-whisper-local` | `local-stt` profile | `small` (int8, CPU; override with `LOCAL_WHISPER_MODEL`) | free, your hardware | 100% offline: nothing leaves your server. |

Raw audio is discarded by default after transcription; when the patient opts in to keeping it, the file is encrypted with AES-256-GCM using a key derived from `DB_KEY` (losing `DB_KEY` loses the audio too) and deleted together with its note. Reconfirm the prices above on the providers' pricing pages before relying on them.

**Before production**

1. Enable Zero Data Retention in the Groq console (Data Controls) and note the date.
2. Put the provider key in `.env` only (`GROQ_API_KEY`, or `OPENAI_API_KEY` for OpenAI); never in the repository, chat or logs.
3. Run the real-device check from the phase plan (dictate, lock the phone mid-recording, recover).

**Running 100% offline (self-hosters with more hardware)**

The default image stays light for a 1 vCPU server. With 4+ cores and ~1 GB of free RAM you can transcribe locally instead:

```bash
docker compose --profile local-stt up -d --build app-local-stt   # builds the image with faster-whisper
```

The `small` model (~500 MB) is downloaded to `data/models` on first use. The two services share the port and the data volume: run one of them, never both.

## Privacy in this phase

- Every note is stored in a single SQLite file encrypted as a whole by SQLCipher; the key lives only in `.env` (`DB_KEY`) and never in the image, the repository or logs. Changing your password never changes the key.
- Traffic to the app is HTTPS at your proxy; the session cookie is `HttpOnly`, `SameSite=Lax` and `Secure` in production.
- On the phone, the composer draft and notes written offline live only in the browser's IndexedDB and are cleared when you log out. The service worker caches the app shell (static assets) and never caches `/api` responses.
- Dictated notes keep the raw transcript verbatim; the raw **audio** is never written to disk by default (it goes from the upload to the provider and is dropped). With "Guardar áudio" on, the file is encrypted with AES-256-GCM under `data/audio/` (key derived from `DB_KEY`) and removed with its note. The active provider is shown to the patient in the review sheet.
- Kept audio is played through an authenticated route that decrypts it in memory per request (`206` range supported, never cached, never written to disk); "Apagar só o áudio" removes the file and its row while the note stays. Connections, sessions and commitments live in the same SQLCipher file; the `+ Conectar` suggestions are computed locally (shared tags, then the FTS5 rank) and never leave the server. Migration `0004_sessions_panel` adds three tables and two nullable columns (additive).
- The appearance choice is kept only in the browser's `localStorage` on that device; a tiny external script (`/theme-init.js`, allowed by the `script-src 'self'` CSP) applies it, the `color-scheme` meta and the `theme-color` metas before the first paint, so no theme flashes.
- Export, deletion controls and the provider transparency screen arrive in Phase 5.

## License

AGPL-3.0 — see [LICENSE](LICENSE).
