# syntax=docker/dockerfile:1
# Between Sessions — one image, one process: uvicorn serves /api/* and the built SPA.
# Stage 1 builds the SPA with the committed package-lock.json (npm ci).
FROM node:24-alpine AS spa
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# Stage 2 installs the backend from the committed uv.lock (uv sync --frozen).
# uv matches the version that generated backend/uv.lock on the build host.
FROM python:3.12-slim-bookworm AS builder
COPY --from=ghcr.io/astral-sh/uv:0.13.15 /uv /uvx /usr/local/bin/
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy
WORKDIR /app
COPY backend/pyproject.toml backend/uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY backend/ ./
RUN uv sync --frozen --no-dev

# Stage 3: non-root runtime serving API + SPA over the /data volume.
FROM python:3.12-slim-bookworm AS runtime
LABEL org.opencontainers.image.title="Between Sessions (Entre Sessões)" \
      org.opencontainers.image.description="Privacy-first, self-hostable PWA for therapy patients." \
      org.opencontainers.image.source="https://github.com/guilherminol/between-sessions" \
      org.opencontainers.image.licenses="AGPL-3.0-only"
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH="/app/.venv/bin:$PATH" \
    STATIC_DIR=/app/static \
    DB_PATH=/data/between-sessions.db
RUN useradd --system --no-create-home --shell /usr/sbin/nologin app \
    && mkdir -p /app /data \
    && chown app:app /data \
    && chmod 700 /data
WORKDIR /app
COPY --from=builder /app/.venv ./.venv
COPY backend/ ./
COPY --from=spa /build/dist ./static
USER app
EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health')"
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips", "127.0.0.1"]
