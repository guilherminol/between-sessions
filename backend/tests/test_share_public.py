"""Phase 5 public share page (SHR-03, SHR-04, ACC-02, D-04): the therapist's page at ``/s/``.

Task 1 of plan 05-04 lands the page builders: one accessible layout, no script, no external
resource, both token sets under ``prefers-color-scheme``, every value escaped, and a gate that
carries neutral metadata only — a link preview never sees a note (D-04 boundary).
Task 2 lands the public router: ``GET /s/{token}`` (the gate, or the state page), the human-click
``POST /s/{token}/open`` that reveals the frozen snapshot and consumes a single-use link exactly
once, and the catch-all that answers the invalid page — never the SPA.
"""

from __future__ import annotations

import logging
import re
import threading
from collections.abc import Iterator
from datetime import datetime
from pathlib import Path
from typing import Any
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.engine import Engine

from app.config import Settings
from app.main import create_app
from app.security_headers import CSP
from app.share.documents import ShareDocument, ShareNote

TOKEN = "abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG"
CREATED_AT = datetime(2026, 12, 26, 22, 41)

#: Markers that exist only in the snapshot: the gate and the state pages never render them.
NOTE_TITLE = "Cena de série disparou busca por certeza"
NOTE_BODY = "Corpo exclusivo da nota um.\nSegunda linha do corpo."
NOTE_TITLE_2 = "Culpa no domingo por tirar tempo próprio"
NOTE_BODY_2 = "CORPO-EXCLUSIVO-DA-NOTA-DOIS"
INTRO = "Abertura opcional da semana."
COMMITMENTS = ("Pausar antes de responder no trabalho", "Uma caminhada por lazer, sem meta")
FOOTER = (
    "Link de leitura única · aberto agora. Este link não abre de novo. "
    "Enviado pelo app Entre Sessões."
)

ROBOTS = '<meta name="robots" content="noindex, nofollow">'
COLOR_SCHEME = '<meta name="color-scheme" content="light dark">'
SINGLE_SENTENCE = (
    "Este resumo foi compartilhado com você por um link de leitura única. Ele abre uma única "
    "vez: toque em Abrir resumo quando puder ler com calma."
)
HOURS24_SENTENCE = (
    "Este resumo foi compartilhado com você por um link temporário. Toque em Abrir resumo para ler."
)
SINGLE_FOOTER = (
    "Enviado pelo app Entre Sessões. Nenhum login é necessário; o link deixa de funcionar "
    "depois de aberto ou revogado."
)
HOURS24_FOOTER = (
    "Enviado pelo app Entre Sessões. Nenhum login é necessário; o link expira ou é revogado "
    "por quem o criou."
)

TOKENS_CSS = Path(__file__).resolve().parents[2] / "frontend" / "src" / "styles" / "tokens.css"


def _document(
    *,
    label: str = "Maria",
    intro: str = INTRO,
    commitments: list[str] | None = None,
) -> ShareDocument:
    """A snapshot as ``POST /api/shares`` freezes it (plan 05-01): two notes, an opening, tags."""
    return ShareDocument(
        title="Resumo para a sessão",
        subtitle="Resumo pré-sessão · 26 de dez.",
        label=label,
        intro=intro,
        notes=[
            ShareNote(
                title=NOTE_TITLE,
                body=NOTE_BODY,
                date="26 de dez.",
                tags=["Ansiedade", "Trabalho"],
            ),
            ShareNote(title=NOTE_TITLE_2, body=NOTE_BODY_2, date="25 de dez.", tags=[]),
        ],
        commitments=list(COMMITMENTS if commitments is None else commitments),
        text="",
    )


def _assert_script_free_standalone(html: str) -> None:
    """No JavaScript and no resource: the page is one document that works in any in-app browser."""
    assert html.startswith("<!DOCTYPE html>")
    assert html.count("<html") == 1 and html.rstrip().endswith("</html>")
    assert '<html lang="pt-BR">' in html
    assert ROBOTS in html and COLOR_SCHEME in html
    for never in (
        "<script",
        "<link",
        "<iframe",
        "<img",
        "src=",
        "http:",
        "https:",
        "url(",
        "@import",
    ):
        assert never not in html, never


# --- Task 1: the page builders ---------------------------------------------------------------


def test_gate_page_is_a_script_free_neutral_card() -> None:
    from app.share.pages import gate_page

    html = gate_page("", TOKEN, "single_use", created_at=CREATED_AT)
    _assert_script_free_standalone(html)
    assert "@media (prefers-color-scheme: light)" in html
    assert "@media (prefers-color-scheme: dark)" in html
    assert "<title>Resumo para a sessão</title>" in html
    assert html.count("<h1") == 1 and "<h1>Resumo para a sessão</h1>" in html
    assert '<p class="pub__eyebrow">Resumo pré-sessão · 26 de dez.</p>' in html
    assert '<p class="pub__by">De Anônimo</p>' in html
    assert f'<p class="pub__explain">{SINGLE_SENTENCE}</p>' in html
    assert f'<form method="post" action="/s/{TOKEN}/open">' in html
    assert '<button type="submit">Abrir resumo</button>' in html
    assert f'<p class="pub__foot">{SINGLE_FOOTER}</p>' in html
    # The gate is built from the link's metadata only: no note text of any kind (D-04).
    for never in (NOTE_TITLE, NOTE_TITLE_2, NOTE_BODY, NOTE_BODY_2, INTRO, *COMMITMENTS):
        assert never not in html, never
    assert 'class="pub__note"' not in html and 'class="pub__body"' not in html


def test_gate_page_names_the_label_and_adapts_the_copy_to_a_temporary_link() -> None:
    from app.share.pages import gate_page

    html = gate_page("Maria", TOKEN, "hours24", created_at=CREATED_AT)
    assert '<p class="pub__by">De Maria</p>' in html
    assert f'<p class="pub__explain">{HOURS24_SENTENCE}</p>' in html
    assert f'<p class="pub__foot">{HOURS24_FOOTER}</p>' in html
    assert SINGLE_SENTENCE not in html and "leitura única" not in html
    # The byline stays optional: an unset or blank label reads as anonymous.
    assert "De Maria" not in gate_page("   ", TOKEN, "hours24", created_at=CREATED_AT)
    assert '<p class="pub__by">De Anônimo</p>' in gate_page("", TOKEN, "hours24")


def test_gate_page_escapes_every_interpolated_value() -> None:
    from app.share.pages import gate_page

    html = gate_page("<b>Maria</b>", 'to"ken', "single_use", created_at=CREATED_AT)
    assert "De &lt;b&gt;Maria&lt;/b&gt;</p>" in html
    assert "<b>Maria" not in html
    assert '<form method="post" action="/s/to&quot;ken/open">' in html
    assert '<meta property="og:title" content="Resumo para a sessão">' in html


def test_gate_page_og_description_is_the_neutral_sentence() -> None:
    """A preview that does read ``og:*`` (R-2) gets the title and one sentence — nothing else."""
    from app.share.pages import gate_page

    for mode, sentence in (("single_use", SINGLE_SENTENCE), ("hours24", HOURS24_SENTENCE)):
        html = gate_page("Maria", TOKEN, mode, created_at=CREATED_AT)
        described = re.findall(r'<meta property="og:description" content="([^"]*)">', html)
        assert described == [sentence], mode
        for never in (NOTE_BODY, NOTE_BODY_2, NOTE_TITLE, INTRO):
            assert never not in html, never


def test_open_page_renders_the_whole_snapshot_and_the_footer() -> None:
    from app.share.pages import open_page

    html = open_page(_document(), FOOTER)
    _assert_script_free_standalone(html)
    assert "<h1>Resumo para a sessão</h1>" in html
    assert '<p class="pub__eyebrow">Resumo pré-sessão · 26 de dez.</p>' in html
    assert '<p class="pub__by">De Maria</p>' in html
    assert f'<p class="pub__intro">{INTRO}</p>' in html
    # One section per note: h2 title, the date with its tags, the serif body.
    assert html.count('<section class="pub__note">') == 2
    assert f"<h2>{NOTE_TITLE}</h2>" in html and f"<h2>{NOTE_TITLE_2}</h2>" in html
    assert '<p class="pub__date">26 de dez. · Ansiedade, Trabalho</p>' in html
    assert '<p class="pub__date">25 de dez.</p>' in html  # no tags: no dangling separator
    assert f'<p class="pub__body">{NOTE_BODY}</p>' in html  # newlines are kept (pre-wrap)
    assert f'<p class="pub__body">{NOTE_BODY_2}</p>' in html
    assert "<h2>Combinados da semana</h2>" in html
    assert "<ol>" + "".join(f"<li>{text}</li>" for text in COMMITMENTS) + "</ol>" in html
    assert f'<p class="pub__foot">{FOOTER}</p>' in html
    assert "Abrir resumo" not in html and "<form" not in html  # already open


def test_open_page_escapes_and_skips_what_is_absent() -> None:
    from app.share.pages import open_page

    document = _document(
        label="",
        intro="",
        commitments=[],
    )
    document.notes[0].title = "Título <script> & cia"
    document.notes[0].body = "Corpo & <b>marca</b>"
    html = open_page(document, FOOTER)
    assert "<h2>Título &lt;script&gt; &amp; cia</h2>" in html
    assert '<p class="pub__body">Corpo &amp; &lt;b&gt;marca&lt;/b&gt;</p>' in html
    assert "<script>" not in html and "<b>marca</b>" not in html
    assert '<p class="pub__by">De Anônimo</p>' in html
    assert 'class="pub__intro"' not in html and "<ol" not in html and "Combinados" not in html


@pytest.mark.parametrize(
    ("builder", "heading", "sentence"),
    [
        (
            "expired_page",
            "Este link expirou",
            "O resumo não está mais disponível. Peça à pessoa um novo link, se precisar.",
        ),
        (
            "consumed_page",
            "Este resumo já foi aberto",
            "Este link era de leitura única e já foi usado. "
            "Peça à pessoa um novo link, se precisar.",
        ),
        (
            "revoked_page",
            "Este link foi revogado",
            "Quem criou o resumo cancelou o link. Fale com a pessoa, se precisar.",
        ),
        ("invalid_page", "Link inválido", "Este link não corresponde a nenhum resumo."),
    ],
)
def test_state_pages_render_their_sentence_and_never_a_note(
    builder: str, heading: str, sentence: str
) -> None:
    from app.share import pages

    html: str = getattr(pages, builder)()
    _assert_script_free_standalone(html)
    assert f"<title>{heading}</title>" in html
    assert html.count("<h1") == 1 and f"<h1>{heading}</h1>" in html
    assert f"<p>{sentence}</p>" in html
    assert '<p class="pub__foot">Enviado pelo app Entre Sessões.</p>' in html
    for never in (
        "<h2",
        'class="pub__note"',
        'class="pub__body"',
        'class="pub__intro"',
        'class="pub__by"',
        "<form",
        "<ol",
    ):
        assert never not in html, never


def test_page_headers_constant() -> None:
    from app.share.pages import PUBLIC_HEADERS

    assert PUBLIC_HEADERS == {"Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow"}


def _colors(block: str) -> dict[str, str]:
    return dict(re.findall(r"(--color-[a-z-]+):\s*(#[0-9A-Fa-f]{6});", block))


def _tokens_of_appearance() -> tuple[dict[str, str], dict[str, str]]:
    """The two token blocks of the frontend: Claro (``:root``) and Cacau (dark appearance)."""
    css = TOKENS_CSS.read_text(encoding="utf-8")
    light = re.search(r":root \{(.*?)\n\}", css, re.S)
    dark = re.search(r":root\[data-appearance='dark'\] \{(.*?)\n\}", css, re.S)
    assert light is not None and dark is not None
    return _colors(light.group(1)), _colors(dark.group(1))


def test_page_css_embeds_both_token_sets_under_the_color_scheme_queries() -> None:
    from app.share.pages import PAGE_CSS

    light, dark = _tokens_of_appearance()
    assert light and dark and set(light) == set(dark)
    light_block = re.search(
        r"@media \(prefers-color-scheme: light\) \{\s*:root \{(.*?)\}", PAGE_CSS, re.S
    )
    dark_block = re.search(
        r"@media \(prefers-color-scheme: dark\) \{\s*:root \{(.*?)\}", PAGE_CSS, re.S
    )
    assert light_block is not None and dark_block is not None
    # The exact hex values of tokens.css, each under its own system appearance.
    assert _colors(light_block.group(1)) == light
    assert _colors(dark_block.group(1)) == dark
    # Every color token exactly twice (once per scheme) and none declared anywhere else.
    declared = re.findall(r"(--color-[a-z-]+):\s*(#[0-9A-Fa-f]{6});", PAGE_CSS)
    assert len(declared) == 2 * len(light)
    for value in dark.values():
        assert value not in light_block.group(1), value
    for value in light.values():
        assert value not in dark_block.group(1), value
    # Typography, spacing and the radii follow too, and the form controls follow the scheme.
    for name in ("--font-serif", "--font-sans", "--space-4", "--radius-lg"):
        assert f"{name}:" in PAGE_CSS
    assert "color-scheme: light dark;" in PAGE_CSS


# --- Task 2: the public router — gate, open + consume, catch-all, headers ---------------------

URL_PREFIX = "http://127.0.0.1:8080/s/"  # the fixture APP_ORIGIN
#: What the therapist's browser sends with the form: the page's own origin (APP_ORIGIN here).
SAME_ORIGIN = {"Origin": "http://127.0.0.1:8080"}
PUBLIC_HEADERS = {"cache-control": "no-store", "x-robots-tag": "noindex, nofollow"}


def _note(client: TestClient, title: str, body: str) -> dict[str, Any]:
    """A text note as the app creates one: the first line is the title, the whole text the body."""
    text = f"{title}\n{body}"
    res = client.post(
        "/api/notes",
        json={"body": text, "client_id": str(uuid4()), "occurred_at": "2026-12-26T10:00:00-03:00"},
    )
    assert res.status_code == 201, res.text
    note = dict(res.json())
    assert note["title"] == title and note["body"] == text
    return note


def _shown(title: str, body: str) -> str:
    """The note body exactly as the open page renders it (escaped; newlines kept)."""
    return f'<p class="pub__body">{title}\n{body}</p>'


def _share(
    client: TestClient, note_ids: list[int], mode: str = "hours24", **extra: Any
) -> dict[str, Any]:
    res = client.post("/api/shares", json={"note_ids": note_ids, "mode": mode, **extra})
    assert res.status_code == 201, res.text
    return dict(res.json())


def _token(created: dict[str, Any]) -> str:
    url: str = created["url"]  # type: ignore[assignment]
    assert url.startswith(URL_PREFIX), url
    return url[len(URL_PREFIX) :]


def _close_session(client: TestClient, commitments: list[str]) -> None:
    res = client.post(
        "/api/appointments",
        json={"held_on": "2026-12-26T18:30:00-03:00", "commitments": commitments},
    )
    assert res.status_code == 201, res.text


def _assert_public_html(res: Any) -> None:
    """Every public answer: standalone HTML, never cached, never indexed, no cookie."""
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("text/html")
    for name, value in PUBLIC_HEADERS.items():
        assert res.headers[name] == value
    assert res.headers["referrer-policy"] == "no-referrer"
    assert res.headers["x-frame-options"] == "DENY"
    assert res.headers["content-security-policy"] == CSP
    assert "set-cookie" not in res.headers
    assert '<html lang="pt-BR">' in res.text and ROBOTS in res.text and COLOR_SCHEME in res.text


@pytest.fixture
def public(settings: Settings) -> Iterator[TestClient]:
    """The therapist's browser: a fresh client over the same encrypted file, no session cookie."""
    with TestClient(create_app(settings)) as c:
        yield c


def test_get_answers_the_neutral_gate_with_the_public_headers(
    client: TestClient, public: TestClient
) -> None:
    first = _note(client, NOTE_TITLE, NOTE_BODY)
    second = _note(client, NOTE_TITLE_2, NOTE_BODY_2)
    created = _share(
        client, [first["id"], second["id"]], mode="single_use", label="Maria", intro=INTRO
    )
    token = _token(created)
    assert dict(public.cookies) == {}  # nobody is logged in on this side

    res = public.get(f"/s/{token}")
    _assert_public_html(res)
    assert "<h1>Resumo para a sessão</h1>" in res.text
    assert '<p class="pub__by">De Maria</p>' in res.text
    assert "Resumo pré-sessão · " in res.text
    assert f'<form method="post" action="/s/{token}/open">' in res.text
    assert '<button type="submit">Abrir resumo</button>' in res.text
    assert SINGLE_SENTENCE in res.text
    # A GET — all a link preview ever does — carries no note and no opening note (D-04).
    for never in (NOTE_BODY, NOTE_BODY_2, NOTE_TITLE, NOTE_TITLE_2, INTRO, 'class="pub__note"'):
        assert never not in res.text, never
    # The link was not consumed by the preview.
    assert client.get("/api/shares").json()[0]["used_at"] is None


def test_post_open_reveals_the_snapshot_and_consumes_a_single_use_link_once(
    client: TestClient, public: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.INFO, logger="between_sessions")
    first = _note(client, NOTE_TITLE, NOTE_BODY)
    second = _note(client, NOTE_TITLE_2, NOTE_BODY_2)
    _close_session(client, list(COMMITMENTS))
    created = _share(
        client,
        [first["id"], second["id"]],
        mode="single_use",
        label="Maria",
        intro=INTRO,
        include_commitments=True,
    )
    token = _token(created)

    opened = public.post(f"/s/{token}/open", headers=SAME_ORIGIN)
    _assert_public_html(opened)
    assert _shown(NOTE_TITLE, NOTE_BODY) in opened.text
    assert _shown(NOTE_TITLE_2, NOTE_BODY_2) in opened.text
    assert f"<h2>{NOTE_TITLE}</h2>" in opened.text and f"<h2>{NOTE_TITLE_2}</h2>" in opened.text
    assert f'<p class="pub__intro">{INTRO}</p>' in opened.text
    assert "<h2>Combinados da semana</h2>" in opened.text
    assert "<li>Pausar antes de responder no trabalho</li>" in opened.text
    assert "Link de leitura única · aberto agora" in opened.text
    assert "Abrir resumo" not in opened.text
    # The read is recorded and cannot repeat: the second POST answers the consumed page.
    listed = client.get("/api/shares").json()
    assert listed[0]["used_at"] is not None and listed[0]["used_at"].endswith("Z")

    again = public.post(f"/s/{token}/open", headers=SAME_ORIGIN)
    _assert_public_html(again)
    assert "<h1>Este resumo já foi aberto</h1>" in again.text
    for never in (NOTE_BODY, NOTE_BODY_2, INTRO, "Combinados da semana"):
        assert never not in again.text, never
    # A reload of the result re-POSTs and sees the same; a plain GET is the consumed page too.
    reload_like = public.get(f"/s/{token}")
    _assert_public_html(reload_like)
    assert (
        "<h1>Este resumo já foi aberto</h1>" in reload_like.text
        and NOTE_BODY not in reload_like.text
    )
    # The application log records the event with id, mode and counts — never the token (D-13).
    assert "share_opened" in caplog.text and "share_refused" in caplog.text
    assert token not in caplog.text and NOTE_BODY not in caplog.text


def test_hours24_link_opens_until_it_expires_and_the_get_still_gates(
    client: TestClient, public: TestClient
) -> None:
    note = _note(client, NOTE_TITLE, NOTE_BODY)
    created = _share(client, [note["id"]], mode="hours24")
    token = _token(created)
    gate = public.get(f"/s/{token}")
    _assert_public_html(gate)
    assert (
        HOURS24_SENTENCE in gate.text and HOURS24_FOOTER in gate.text and NOTE_BODY not in gate.text
    )
    # Opens more than once; never consumed.
    for _ in range(2):
        opened = public.post(f"/s/{token}/open", headers=SAME_ORIGIN)
        _assert_public_html(opened)
        assert _shown(NOTE_TITLE, NOTE_BODY) in opened.text
        assert "Este link expira em " in opened.text and "(UTC)" in opened.text
        assert "leitura única" not in opened.text
    assert client.get("/api/shares").json()[0]["used_at"] is None
    # The GET keeps gating after an open: a preview never learns the content.
    gate = public.get(f"/s/{token}")
    _assert_public_html(gate)
    assert '<button type="submit">Abrir resumo</button>' in gate.text and NOTE_BODY not in gate.text


def test_revoked_link_is_refused_on_get_and_post(client: TestClient, public: TestClient) -> None:
    note = _note(client, NOTE_TITLE, NOTE_BODY)
    created = _share(client, [note["id"]], mode="single_use")
    token = _token(created)
    assert client.delete(f"/api/shares/{created['id']}").status_code == 204
    gate = public.get(f"/s/{token}")
    _assert_public_html(gate)
    assert "<h1>Este link foi revogado</h1>" in gate.text and NOTE_BODY not in gate.text
    refused = public.post(f"/s/{token}/open", headers=SAME_ORIGIN)
    _assert_public_html(refused)
    assert "<h1>Este link foi revogado</h1>" in refused.text and NOTE_BODY not in refused.text


def test_expired_link_is_refused_on_get_and_post(
    client: TestClient, public: TestClient, raw_engine: Engine
) -> None:
    note = _note(client, NOTE_TITLE, NOTE_BODY)
    created = _share(client, [note["id"]], mode="hours24")
    token = _token(created)
    with raw_engine.begin() as conn:
        conn.execute(
            text("UPDATE shares SET expires_at = '2026-12-20 10:00:00' WHERE id = :id"),
            {"id": created["id"]},
        )
    gate = public.get(f"/s/{token}")
    _assert_public_html(gate)
    assert "<h1>Este link expirou</h1>" in gate.text and NOTE_BODY not in gate.text
    refused = public.post(f"/s/{token}/open", headers=SAME_ORIGIN)
    _assert_public_html(refused)
    assert "<h1>Este link expirou</h1>" in refused.text and NOTE_BODY not in refused.text


def test_open_page_shows_snapshot_after_note_deleted(
    client: TestClient, public: TestClient
) -> None:
    """Frozen means frozen on the public side: the page reads ``share.snapshot``, never notes."""
    first = _note(client, NOTE_TITLE, NOTE_BODY)
    second = _note(client, NOTE_TITLE_2, NOTE_BODY_2)
    created = _share(client, [first["id"], second["id"]], mode="hours24")
    token = _token(created)
    edited = client.patch(
        f"/api/notes/{first['id']}",
        json={"title": "Título editado", "body": "CORPO-EDITADO-DEPOIS-DO-LINK"},
    )
    assert edited.status_code == 200, edited.text
    assert client.delete(f"/api/notes/{second['id']}").status_code == 204
    assert client.get(f"/api/notes/{second['id']}").status_code == 404

    opened = public.post(f"/s/{token}/open", headers=SAME_ORIGIN)
    _assert_public_html(opened)
    assert f"<h2>{NOTE_TITLE}</h2>" in opened.text and _shown(NOTE_TITLE, NOTE_BODY) in opened.text
    assert opened.text.count('<section class="pub__note">') == 2
    assert (
        f"<h2>{NOTE_TITLE_2}</h2>" in opened.text
        and _shown(NOTE_TITLE_2, NOTE_BODY_2) in opened.text
    )
    assert "CORPO-EDITADO-DEPOIS-DO-LINK" not in opened.text and "Título editado" not in opened.text


def test_unknown_or_malformed_links_answer_the_invalid_page(
    client: TestClient, public: TestClient
) -> None:
    note = _note(client, NOTE_TITLE, NOTE_BODY)
    token = _token(_share(client, [note["id"]], mode="hours24"))
    for path in (
        "/s/not-a-token",
        "/s/",  # no token at all
        "/s/abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG",  # well-formed, matches no row
        f"/s/{token}/extra",  # the catch-all wins under a real token too
        f"/s/{token}/open",  # the open route is POST-only: a GET is an invalid link
        f"/s/{token[:-1]}",  # one character short of a real token
    ):
        res = public.get(path)
        assert res.status_code == 404, path
        assert res.headers["content-type"].startswith("text/html"), path
        for name, value in PUBLIC_HEADERS.items():
            assert res.headers[name] == value, (path, name)
        assert (
            "<h1>Link inválido</h1>" in res.text
            and "Este link não corresponde a nenhum resumo." in res.text
        )
        assert "De " not in res.text and "set-cookie" not in res.headers


def test_cross_site_open_is_refused_by_the_origin_check_and_consumes_nothing(
    client: TestClient, public: TestClient
) -> None:
    note = _note(client, NOTE_TITLE, NOTE_BODY)
    token = _token(_share(client, [note["id"]], mode="single_use"))
    for headers in ({"Sec-Fetch-Site": "cross-site"}, {"Origin": "https://evil.example"}):
        res = public.post(f"/s/{token}/open", headers=headers)
        assert res.status_code == 403, headers
        assert res.json() == {"detail": "origin not allowed"} and NOTE_BODY not in res.text
    # The refused attempts did not spend the single read.
    opened = public.post(f"/s/{token}/open", headers=SAME_ORIGIN)
    assert opened.status_code == 200 and _shown(NOTE_TITLE, NOTE_BODY) in opened.text


#: What Chromium sends for the `Abrir resumo` form POST on a page served with
#: `Referrer-Policy: no-referrer` (Fetch, "append a request Origin header": a non-CORS request
#: under that policy serializes `Origin` as `null`; the browser's own Fetch Metadata still says
#: the request is same-origin). Found by the Phase 5 e2e (plan 05-08, share.spec (h)).
BROWSER_FORM_POST = {
    "Origin": "null",
    "Sec-Fetch-Site": "same-origin",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Dest": "document",
    "Content-Type": "application/x-www-form-urlencoded",
}


def test_browser_form_post_under_no_referrer_opens_the_resumo(
    client: TestClient, public: TestClient
) -> None:
    note = _note(client, NOTE_TITLE, NOTE_BODY)
    token = _token(_share(client, [note["id"]], mode="single_use"))
    opened = public.post(f"/s/{token}/open", headers=BROWSER_FORM_POST)
    assert opened.status_code == 200, opened.text
    assert _shown(NOTE_TITLE, NOTE_BODY) in opened.text
    # ... and spent the single read exactly once.
    again = public.post(f"/s/{token}/open", headers=BROWSER_FORM_POST)
    assert again.status_code == 200 and "<h1>Este resumo já foi aberto</h1>" in again.text
    assert NOTE_BODY not in again.text


@pytest.mark.parametrize(
    "headers",
    [
        pytest.param({"Origin": "null"}, id="null-origin-without-fetch-metadata"),
        pytest.param(
            {"Origin": "null", "Sec-Fetch-Site": "cross-site"}, id="null-origin-cross-site"
        ),
        pytest.param({"Origin": "null", "Sec-Fetch-Site": "same-site"}, id="null-origin-same-site"),
        pytest.param(
            {"Origin": "null", "Sec-Fetch-Site": "none"}, id="null-origin-fetch-site-none"
        ),
    ],
)
def test_null_origin_without_a_same_origin_attestation_is_refused(
    client: TestClient, public: TestClient, headers: dict[str, str]
) -> None:
    note = _note(client, NOTE_TITLE, NOTE_BODY)
    token = _token(_share(client, [note["id"]], mode="single_use"))
    res = public.post(f"/s/{token}/open", headers=headers)
    assert res.status_code == 403, headers
    assert res.json() == {"detail": "origin not allowed"} and NOTE_BODY not in res.text
    # Nothing was spent: the page's own origin still opens it.
    opened = public.post(f"/s/{token}/open", headers=SAME_ORIGIN)
    assert opened.status_code == 200 and _shown(NOTE_TITLE, NOTE_BODY) in opened.text


def test_two_concurrent_opens_of_a_single_use_link_yield_one_open_and_one_consumed(
    client: TestClient, settings: Settings
) -> None:
    note = _note(client, NOTE_TITLE, NOTE_BODY)
    token = _token(_share(client, [note["id"]], mode="single_use"))
    app = create_app(settings)
    browsers = (TestClient(app), TestClient(app))
    answers: dict[int, Any] = {}
    start_together = threading.Barrier(2)

    def _open(key: int) -> None:
        start_together.wait(timeout=10)
        answers[key] = browsers[key].post(f"/s/{token}/open", headers=SAME_ORIGIN)

    with browsers[0], browsers[1]:
        threads = [threading.Thread(target=_open, args=(key,)) for key in range(2)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(timeout=60)
    assert len(answers) == 2
    pages = [res.text for res in answers.values()]
    assert all(res.status_code == 200 for res in answers.values())
    opened = [page for page in pages if _shown(NOTE_TITLE, NOTE_BODY) in page]
    consumed = [page for page in pages if "<h1>Este resumo já foi aberto</h1>" in page]
    assert len(opened) == 1 and len(consumed) == 1
    assert NOTE_BODY not in consumed[0]


# --- Task 3: the per-IP budget of the public routes (30 requests / minute, R-8) -----------------

RATE_LIMITED = {"detail": "too_many_requests"}


def test_public_routes_are_rate_limited(client: TestClient, public: TestClient) -> None:
    note = _note(client, NOTE_TITLE, NOTE_BODY)
    token = _token(_share(client, [note["id"]], mode="single_use"))
    for _ in range(30):
        assert public.get(f"/s/{token}").status_code == 200
    refused = public.get(f"/s/{token}")
    assert refused.status_code == 429
    assert refused.json() == RATE_LIMITED
    assert int(refused.headers["retry-after"]) >= 1
    # A public answer stays a public answer: never cached, never indexed.
    assert refused.headers["cache-control"] == "no-store"
    assert refused.headers["x-robots-tag"] == "noindex, nofollow"
    assert NOTE_BODY not in refused.text
    # The budget guards the mutating route and the unknown tokens too — before anything is
    # looked up, so guessing tokens or flooding opens costs the same.
    blocked = public.post(f"/s/{token}/open", headers=SAME_ORIGIN)
    assert blocked.status_code == 429 and blocked.json() == RATE_LIMITED
    assert public.get("/s/not-a-token").status_code == 429
    # The refused open did not spend the single read.
    assert client.get("/api/shares").json()[0]["used_at"] is None


def test_public_post_open_counts_towards_the_same_budget(
    client: TestClient, public: TestClient
) -> None:
    note = _note(client, NOTE_TITLE, NOTE_BODY)
    token = _token(_share(client, [note["id"]], mode="hours24"))
    for _ in range(30):
        assert public.post(f"/s/{token}/open", headers=SAME_ORIGIN).status_code == 200
    # One budget per IP for the whole namespace: the gate is refused after 30 opens.
    assert public.get(f"/s/{token}").status_code == 429


def test_public_rate_limit_is_per_client_ip(client: TestClient, settings: Settings) -> None:
    note = _note(client, NOTE_TITLE, NOTE_BODY)
    token = _token(_share(client, [note["id"]]))
    app = create_app(settings)
    with TestClient(app) as flooded, TestClient(app, client=("203.0.113.9", 50000)) as elsewhere:
        for _ in range(30):
            assert flooded.get(f"/s/{token}").status_code == 200
        assert flooded.get(f"/s/{token}").status_code == 429
        # The same link from another address is served: the key is the client IP, not the link.
        assert elsewhere.get(f"/s/{token}").status_code == 200
        assert elsewhere.post(f"/s/{token}/open", headers=SAME_ORIGIN).status_code == 200


def test_public_rate_limit_follows_the_configured_budget(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    from app.config import Settings, get_settings

    monkeypatch.setenv("SHARE_RATE_LIMIT_PER_MINUTE", "3")
    get_settings.cache_clear()
    configured = Settings()
    assert configured.share_rate_limit_per_minute == 3
    note = _note(client, NOTE_TITLE, NOTE_BODY)
    token = _token(_share(client, [note["id"]]))
    with TestClient(create_app(configured)) as therapist:
        for _ in range(3):
            assert therapist.get(f"/s/{token}").status_code == 200
        assert therapist.get(f"/s/{token}").status_code == 429
