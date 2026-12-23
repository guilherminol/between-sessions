"""PLT-04: one process serves the SPA with an index.html fallback; /api never gets the SPA."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.security_headers import CSP


def _build_dist(root: Path) -> Path:
    dist = root / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text(
        '<!doctype html><html lang="pt-BR"><head><title>Entre Sessões</title></head>'
        '<body><div id="root"></div><script type="module" src="/assets/app-abc.js"></script>'
        "</body></html>",
        encoding="utf-8",
    )
    (dist / "assets" / "app-abc.js").write_text("console.log('ok')", encoding="utf-8")
    (dist / "manifest.webmanifest").write_text('{"name":"Entre Sessões"}', encoding="utf-8")
    # Pre-paint theme resolver (Sketch 006): a classic external script, allowed by script-src 'self'
    (dist / "theme-init.js").write_text(
        "(function(){document.documentElement.setAttribute('data-appearance','light');})();",
        encoding="utf-8",
    )
    return dist


def test_spa_is_served_with_fallback(tmp_path: Path, settings: Settings) -> None:
    dist = _build_dist(tmp_path)
    settings.static_dir = str(dist)
    app: Any = create_app(settings)
    with TestClient(app) as client:
        home = client.get("/")
        assert home.status_code == 200
        assert 'lang="pt-BR"' in home.text
        assert home.headers["content-type"].startswith("text/html")

        for route in ("/login", "/sessions", "/settings"):
            res = client.get(route)
            assert res.status_code == 200, route
            assert 'lang="pt-BR"' in res.text

        assert client.get("/assets/app-abc.js").status_code == 200
        assert client.get("/manifest.webmanifest").status_code == 200
        assert client.get("/missing.png").status_code == 404  # files with extension: no fallback


def test_theme_init_script_is_served_under_the_csp(tmp_path: Path, settings: Settings) -> None:
    """PLT-04 / Sketch 006: the no-flash theme script is a static file, never the SPA fallback."""
    settings.static_dir = str(_build_dist(tmp_path))
    app: Any = create_app(settings)
    with TestClient(app) as client:
        res = client.get("/theme-init.js")
        assert res.status_code == 200
        assert res.headers["content-type"].startswith(("text/javascript", "application/javascript"))
        assert "data-appearance" in res.text
        assert res.headers["content-security-policy"] == CSP
        assert "script-src 'self'" in res.headers["content-security-policy"]


def test_api_unknown_is_json_404_never_the_spa(tmp_path: Path, settings: Settings) -> None:
    dist = _build_dist(tmp_path)
    settings.static_dir = str(dist)
    app: Any = create_app(settings)
    with TestClient(app) as client:
        res = client.get("/api/unknown")
        assert res.status_code == 404
        assert res.headers["content-type"].startswith("application/json")
        assert res.json() == {"detail": "Not Found"}
        assert "lang=" not in res.text
        assert res.headers["cache-control"] == "no-store"


def test_without_dist_the_api_still_answers(tmp_path: Path, settings: Settings) -> None:
    settings.static_dir = str(tmp_path / "empty")
    app: Any = create_app(settings)
    with TestClient(app) as client:
        assert client.get("/api/health").status_code == 200
        assert client.get("/").status_code == 404
