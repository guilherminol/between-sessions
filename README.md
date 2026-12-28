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
- **Contained AI** — on demand only, behind a highlighted consent: `✦ Organizar texto` (an editable preview; the raw transcript never changes), `✦ Reescrever` (the same idea rewritten in the first person; the typed note keeps its first version under `Texto original`), `✦ Sugerir tags` and `✦ Sugerir conexões` (one-tap suggestions with a short reason), `✦ Agrupar por tema` on the Pauta (view only), a hybrid pattern radar (local recurrences for free, `✦ Sintetizar padrão` on tap) and `✦ Pergunta IA` (one or two reflective questions saved on the note; no chat). It never acts as a therapist, never advises, diagnoses or coaches; a self-harm signal answers only the factual CVV block (188).
- **Selective sharing** — everything is private by default. Share only the notes you choose through a temporary, revocable, read-only link.
- **Sessions panel** — the Sessões tab holds the agenda (`Pauta`) and a dated `Linha do tempo`. Every note is `Para levar` until the session; the note sheet edits title and clean text (the raw transcript never changes), tags emotions and triggers in one tap, plays and erases kept audio (the CSP allows the player's Blob URL through `media-src 'self' blob:`, and a failed load says so instead of a silent player), links notes in both directions with local suggestions and deletes with confirmation. After the appointment, a 3-step skippable flow (triage, what resonated with optional dictation, the week's commitments) closes the session: `‹ Voltar` goes back one step, the stepper jumps to any step and `Fechar` leaves without saving, every answer kept on the way; pending items roll to the next agenda by themselves and the record stays editable on the timeline. The Caderno and the timeline share a search bar (FTS5 inside the encrypted database) and a tag filter.
- **Appearance** — Automático (follows the system), Claro or Escuro, chosen in Ajustes. The dark theme is a warm "Cacau" palette (Sketch 006) with WCAG AA contrast. The `<meta name="color-scheme">` and the CSS `color-scheme` follow the choice (`only light` when Claro is forced), which opts the page out of Chrome's Auto Dark Theme; Samsung Internet's own "force dark mode for web content" can still repaint pages and has to be switched off in that browser's settings.

## Stack

- **Frontend:** React + Vite PWA (TypeScript), installable on iOS and Android. UI in Brazilian Portuguese, structured for future i18n.
- **Backend:** FastAPI (Python).
- **Speech to text:** pluggable `STTProvider` — Groq `whisper-large-v3-turbo` by default, with `openai` and `faster-whisper-local` adapters for self-hosters with more hardware.
- **Language model (contained AI):** pluggable `LLMProvider` over the same `openai` SDK — Groq `openai/gpt-oss-120b` by default (Zero Data Retention), with `openrouter` (per-request `provider.zdr`) and `ollama-local` adapters. No embeddings, no vector store: every semantic feature is one on-demand call over a local SQL pre-filter.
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

4. Add the proxy site block from `deploy/Caddyfile.example` (or `deploy/nginx.conf.example`) pointing at `127.0.0.1:8080` and reload your proxy. Only the proxy reaches the app; the container publishes nothing else. The public share page of Phase 5 lives under `/s/` on the same process, so it needs no extra proxy rule.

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

### Contained AI (Phase 4)

Nothing AI runs by itself. Every `✦` button is the only trigger, the first tap of any of them shows a highlighted consent (LGPD art. 11, I) that is recorded on the server and can be revoked in `Ajustes › IA`, and the card there names the active provider (external or local) for both AI and transcription.

| Feature | What is sent to the provider | What comes back |
|---|---|---|
| `✦ Organizar texto` | the note's clean text (≤ 6 000 chars) | an editable preview; `Aceitar` is the only way the note changes (`PATCH /api/notes/{id}` with `body` and `preserve_original`; the raw transcript is never sent) |
| `✦ Reescrever` | the note's clean text (≤ 6 000 chars) | the same idea rewritten in the first person, clear and easy to read; an editable preview accepted like the organizer's |
| `✦ Sugerir tags` | title, text and current tags | ≤ 5 tags as ghost chips, one tap each |
| `✦ Sugerir conexões` | the note plus ≤ 8 local candidates (title + 280 chars) | 1–3 suggestions with a one-sentence reason, linked through the Phase 3 route |
| `✦ Sintetizar padrão` | the note plus ≤ 12 notes behind its local recurrences | one short synthesis (≤ 360 chars) with the related notes |
| `✦ Pergunta IA` | the note, its linked titles and recent tags | 1–2 open questions, saved on the note (the only thing the AI module ever writes) |
| `✦ Agrupar por tema` | the current agenda items (title + tags) | themed groups, a view state only — no note changes |

**The kept original.** The first time an AI preview is accepted on a **typed** note (`✦ Organizar texto` or `✦ Reescrever`), the server snapshots the text as it was in `notes.original_body` (migration `0006_note_original_body`, additive) — once, never again. The bar then shows `Texto original`, a read-only drawer in the `Texto bruto` style with `Restaurar original`, which only puts that text back as the note's body. Voice notes keep nothing extra: their original is the raw transcript, already immutable.

**Three guardrail layers** (AIS-04): a restricted PT-BR system prompt (never advises, diagnoses, prescribes or coaches; only the requested JSON); a deterministic output validator in the backend (schema, length caps, PT-BR lexicons for prescriptive/diagnostic/coaching language, content preservation for the organizer, ids restricted to the local pre-filter) that redoes a bad answer once and otherwise answers `422 ai_output_refused` without showing it (the organizer must keep the person's words; the rewriter may change them and is only bounded by a growth cap); and an adversarial prompt suite in the tests (diagnosis request, direct advice, "o que devo fazer?", a therapeutic-chat attempt, injection) that proves crisis inputs never reach the provider and refused outputs never reach the patient. On a **crisis signal** on the input (checked locally before any call) every feature answers only the factual block: `CVV · ligue 188` (24 h, free, confidential) and a reminder to talk to the therapist or someone trusted — no attempt to attend or advise.

Prompts and completions are never logged (only `task`, `provider`, `model`, `elapsed_ms`, `outcome`) and never cached.

| `LLM_PROVIDER` | Model (default) | Data retention |
|---|---|---|
| `groq` (default) | `openai/gpt-oss-120b` (override with `LLM_MODEL`) | Zero Data Retention is an **account-level** toggle in [Data Controls](https://console.groq.com/settings/data-controls); confirm it is **global** (chat completions included). |
| `openrouter` | `openai/gpt-oss-120b` | The app sends the per-request `provider.zdr` flag; also set the workspace privacy setting to **"ZDR only"**, otherwise "Safety Retention" endpoints stay eligible. |
| `ollama-local` | `qwen3:4b` | 100% local, for bigger self-hosted machines only (this VPS has no GPU). |

Env keys: `LLM_PROVIDER`, `LLM_MODEL`, `OPENROUTER_API_KEY` (only with `openrouter`), `OLLAMA_BASE_URL`, `LLM_TIMEOUT_SECONDS` (default 20), `AI_PROVIDER_ZDR` (default `true`, shown as "sem retenção" in Ajustes). `GROQ_API_KEY` is the transcription key, reused. `LLM_PROVIDER=fake` exists for the automated tests only and is refused in production.

### Selective sharing & privacy (Phase 5)

**Share only what you choose.** `Compartilhar seleção` on Sessões › Pauta opens a two-step sheet. Step 1 lists the current agenda on top with nothing checked, a search over the whole Caderno (FTS5) to include any other note, and an optional, unchecked block with the commitments of the last session; `Texto bruto`, `Texto original`, audio, offline drafts and the AI's questions never enter a share. Step 2 is the therapist's card itself: the selected notes exactly as they are on the server at that moment (a deterministic document — the same object the public page renders), an optional opening note you write yourself or fill with `✦ Sintetizar abertura` (2–3 editable lines through the Phase 4 consent door and guardrails; a crisis signal among the selected notes answers only the CVV block and the share itself keeps working), and an optional alias — `De Anônimo` when left empty.

**Three modes** (Sketch 005): `Expira 24h` (the link works for 24 hours, as many opens as you like), `1 leitura` (the link opens exactly once) and `Só texto` (copies the formatted text to the clipboard; **no link is ever created on the server**). `Criar link temporário` freezes a snapshot — editing or deleting a note afterwards never changes a link already made — and shows the URL with `Copiar` (`✓ Link copiado!`) and `Revogar link` on its own row behind a confirmation. Ajustes › Privacidade e dados lists the active links with the same revoke.

**The public page** (`/s/<token>`: server-rendered HTML, no JavaScript, no login). The token carries 256 bits of randomness and only its SHA-256 is stored. A plain `GET` — all a WhatsApp, Telegram or search-bot preview ever does — answers only the neutral card (`Resumo para a sessão`, `De Anônimo` or the alias, one sentence); the notes appear only after the human tap on `Abrir resumo` (a real `<form method="post">`), which is also what consumes a `1 leitura` link. Expired, already-opened, revoked and unknown links are four calm one-line pages that never show a note. Every answer carries `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow` and `Referrer-Policy: no-referrer`, sets no cookie, is rate-limited per IP, and the token never reaches the application's access log (`/s/[redacted]`).

**Your data, in two files or gone.** Ajustes › Privacidade e dados has `Exportar JSON` and `Exportar Markdown` (`entre-sessoes-YYYY-MM-DD.json` / `.md`: every note with its raw transcript and kept original, tags, connections, sessions, commitments and the consent record — no password hashes, no keys, no WebAuthn data, no audio bytes; a notice says so when audio is kept). `Apagar todos os meus dados` is a dialog that requires typing `APAGAR`: it removes every note, transcript, original, tag, connection, session, commitment, share and encrypted audio file, the AI consent and the drafts on the phone, and **keeps the login and the passkeys** (no setup secret again). `Quem processa seus dados` opens the transparency drawer — storage (always on your server, SQLCipher), the active transcription and the active AI, each with what stays, what leaves, the retention and the official privacy policy link of the external provider — right above the IA card.

**Deploy notes.** Migration `0007_shares` runs at startup (additive). `/s/` needs no new proxy rule: both examples forward every path to the one process. Two optional keys:

| Key | Default | Meaning |
|---|---|---|
| `PUBLIC_BASE_URL` | empty (= `APP_ORIGIN`) | Origin used to build the copied link; set it only if the public origin differs from the app origin. |
| `SHARE_RATE_LIMIT_PER_MINUTE` | `30` | Requests per minute per client IP on `/s/*` (GET and POST together); the 31st answers `429`. |

The app's uvicorn access log keeps method, status and client for `/s/[redacted]`. If you run Nginx, its **own** `access.log` still records the request line with the token: add `location /s/ { access_log off; proxy_pass http://127.0.0.1:8080; }` or drop `$request` from the log format so the proxy log matches the app's (Caddy logs nothing unless `log` is enabled).

## Privacy in this phase

- Every note is stored in a single SQLite file encrypted as a whole by SQLCipher; the key lives only in `.env` (`DB_KEY`) and never in the image, the repository or logs. Changing your password never changes the key.
- Traffic to the app is HTTPS at your proxy; the session cookie is `HttpOnly`, `SameSite=Lax` and `Secure` in production.
- On the phone, the composer draft and notes written offline live only in the browser's IndexedDB and are cleared when you log out. The service worker caches the app shell (static assets) and never caches `/api` responses.
- Dictated notes keep the raw transcript verbatim; the raw **audio** is never written to disk by default (it goes from the upload to the provider and is dropped). With "Guardar áudio" on, the file is encrypted with AES-256-GCM under `data/audio/` (key derived from `DB_KEY`) and removed with its note. The active provider is shown to the patient in the review sheet.
- Kept audio is played through an authenticated route that decrypts it in memory per request (`206` range supported, never cached, never written to disk); "Apagar só o áudio" removes the file and its row while the note stays. Connections, sessions and commitments live in the same SQLCipher file; the `+ Conectar` suggestions are computed locally (shared tags, then the FTS5 rank) and never leave the server. Migration `0004_sessions_panel` adds three tables and two nullable columns (additive).
- The appearance choice is kept only in the browser's `localStorage` on that device; a tiny external script (`/theme-init.js`, allowed by the `script-src 'self'` CSP) applies it, the `color-scheme` meta and the `theme-color` metas before the first paint, so no theme flashes.
- Contained AI: the consent is a nullable timestamp on the user row (`users.ai_consent_at`, migration `0005_contained_ai`, additive); every `/api/ai/*` route answers `403 ai_consent_required` without it, and a revocation applies on the next call. The saved reflective questions live on the note (`notes.ai_questions`), inside the same SQLCipher file, and so does the kept original of a typed note (`notes.original_body`, migration `0006_note_original_body`, additive). Nothing AI is logged or cached, and a crisis text never reaches the provider.
- Selective sharing (Phase 5): a share is a **frozen snapshot** (titles, bodies, dates, tags and commitments — no note ids, never a raw transcript, an original or audio) behind a 256-bit token of which only the SHA-256 is stored, in the same SQLCipher file (`shares`, migration `0007_shares`, additive). The public page answers a `GET` with neutral metadata only; the content is revealed by the `POST` of the `Abrir resumo` tap, with `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer`, no cookies and a per-IP rate limit; the token is redacted from the access log, a link is a one-way hash (the list API never rebuilds it), and expiry or revocation invalidates it at once.
- Export and deletion (Phase 5, LGPD art. 18): `Exportar JSON` / `Exportar Markdown` in Ajustes › Privacidade e dados carry every text — raw transcripts and kept originals included — plus tags, connections, sessions, commitments and the consent record, and never a password hash, a key, WebAuthn data or an audio byte. `Apagar todos os meus dados` (typing `APAGAR`) erases every patient table and every encrypted audio file on the server, then the drafts on the phone, while keeping the account and the passkeys; the erase is logged with counts only.
- Transparency (Phase 5): `Quem processa seus dados` lists the three real processors of the instance — storage, the active transcription, the active AI — with what stays on the server, what leaves, the retention and the official policy link of each external provider, read from `/api/ai/status` (never a hard-coded provider name).

## License

AGPL-3.0 — see [LICENSE](LICENSE).
