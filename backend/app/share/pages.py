"""The therapist's public page: server-rendered HTML, no JavaScript (D-04, R-3).

One standalone document per state — the neutral gate, the open summary, and the expired /
consumed / revoked / invalid pages — over a single accessible layout that follows the system
appearance through ``prefers-color-scheme`` (both token sets of ``frontend/src/styles/tokens.css``
are embedded here, so the page needs no request beyond itself). Every interpolated value is
HTML-escaped; nothing loads a script or an external resource, so any in-app browser renders it.

The gate is built from the link's metadata only (the alias, the mode, the creation date): a
``GET`` — and therefore a link preview, which only ever issues a ``GET`` — never carries a note
(R-2). The snapshot is rendered by ``open_page`` alone, from the document the caller parsed
after the consume guard of ``POST /s/{token}/open``.
"""

from __future__ import annotations

from datetime import datetime
from html import escape

from app.share.documents import ShareDocument, ShareNote, format_short_date

#: On every public answer: never cached, never indexed (the ``<meta name="robots">`` is its twin).
PUBLIC_HEADERS: dict[str, str] = {
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex, nofollow",
}

# --- The PT-BR copy of the five pages (05-UI-SPEC.md, "Public page copy") -------------------

TITLE = "Resumo para a sessão"
EYEBROW = "Resumo pré-sessão"
ANONYMOUS = "Anônimo"
OPEN_BUTTON = "Abrir resumo"
COMMITMENTS_TITLE = "Combinados da semana"
SENT_BY_APP = "Enviado pelo app Entre Sessões."

GATE_SINGLE = (
    "Este resumo foi compartilhado com você por um link de leitura única. Ele abre uma única "
    "vez: toque em Abrir resumo quando puder ler com calma."
)
GATE_HOURS24 = (
    "Este resumo foi compartilhado com você por um link temporário. Toque em Abrir resumo para ler."
)
GATE_FOOTER_SINGLE = (
    f"{SENT_BY_APP} Nenhum login é necessário; o link deixa de funcionar depois de aberto "
    "ou revogado."
)
GATE_FOOTER_HOURS24 = (
    f"{SENT_BY_APP} Nenhum login é necessário; o link expira ou é revogado por quem o criou."
)
OPEN_FOOTER_SINGLE = (
    f"Link de leitura única · aberto agora. Este link não abre de novo. {SENT_BY_APP}"
)
#: ``og:description`` of the open page: neutral on purpose — a POST answer is never previewed,
#: but the description still names no content.
OPEN_DESCRIPTION = f"{TITLE} enviado pelo app Entre Sessões."

EXPIRED = (
    "Este link expirou",
    "O resumo não está mais disponível. Peça à pessoa um novo link, se precisar.",
)
CONSUMED = (
    "Este resumo já foi aberto",
    "Este link era de leitura única e já foi usado. Peça à pessoa um novo link, se precisar.",
)
REVOKED = (
    "Este link foi revogado",
    "Quem criou o resumo cancelou o link. Fale com a pessoa, se precisar.",
)
INVALID = ("Link inválido", "Este link não corresponde a nenhum resumo.")

# --- The stylesheet: the `.pub*` rules of Sketch 009 over the app's tokens ------------------
# Hex values are literal copies of tokens.css (Claro under `light`, Cacau under `dark`);
# tests/test_share_public.py keeps the two in sync. Element selectors style the few controls so
# the markup stays bare (`<h1>`, `<form method="post">`, `<button type="submit">`).

PAGE_CSS = """:root {
  color-scheme: light dark;
  --font-serif: Georgia, "Iowan Old Style", "Palatino Linotype", Palatino, serif;
  --font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --space-6: 24px;
  --radius-md: 12px;
  --radius-lg: 18px;
}
@media (prefers-color-scheme: light) {
  :root {
    --color-bg: #F7F4EE;
    --color-surface: #FFFDF9;
    --color-surface-subtle: #EFE9DF;
    --color-border: #E5DDD0;
    --color-card-border: #E5DDD0;
    --color-border-strong: #8E8274;
    --color-text: #26221E;
    --color-text-muted: #6E655B;
    --color-primary: #8E5238;
    --color-primary-hover: #75422C;
    --color-on-primary: #FFFDF9;
    --color-primary-soft: #F5EAE4;
    --color-primary-text: #7A432C;
    --color-secondary-soft: #EAF1EC;
    --color-secondary-text: #3F6352;
    --color-success: #3F6A58;
    --color-warning: #A67532;
    --color-danger: #A94B3E;
    --color-danger-soft: #F6E6E2;
  }
}
@media (prefers-color-scheme: dark) {
  :root {
    --color-bg: #231714;
    --color-surface: #31221C;
    --color-surface-subtle: #3E2B24;
    --color-border: #4E382E;
    --color-card-border: #4E382E;
    --color-border-strong: #8A6D5A;
    --color-text: #F5EDE3;
    --color-text-muted: #C0AE9E;
    --color-primary: #E3A75B;
    --color-primary-hover: #EFB66E;
    --color-on-primary: #231714;
    --color-primary-soft: #46301F;
    --color-primary-text: #F0C58C;
    --color-secondary-soft: #31392C;
    --color-secondary-text: #C2D2B2;
    --color-success: #A6C9A0;
    --color-warning: #E8B96C;
    --color-danger: #F09C8E;
    --color-danger-soft: #46261F;
  }
}
* { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  background: var(--color-bg);
  color: var(--color-text);
  font-family: var(--font-sans);
  font-size: 16px;
  line-height: 1.5;
  -webkit-text-size-adjust: 100%;
  overflow-wrap: anywhere;
}
.pub {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  max-width: 640px;
  min-height: 100vh;
  margin: 0 auto;
  padding: var(--space-5) 20px var(--space-6);
}
.pub header { display: flex; flex-direction: column; gap: var(--space-2); }
.pub__eyebrow {
  margin: 0;
  font-size: 11px;
  font-weight: 600;
  color: var(--color-primary-text);
  text-transform: uppercase;
  letter-spacing: 0.08em;
}
.pub h1 {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 26px;
  font-weight: 600;
  line-height: 1.2;
}
.pub__by { margin: 0; font-size: 13px; color: var(--color-text-muted); }
.pub__explain { margin: 0; font-size: 15px; line-height: 1.6; }
.pub__intro {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 16px;
  line-height: 1.6;
  white-space: pre-wrap;
}
.pub__note {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding-top: var(--space-3);
  border-top: 1px solid var(--color-border);
}
.pub h2 {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 18px;
  font-weight: 600;
  line-height: 1.3;
}
.pub__date { margin: 0; font-size: 12px; color: var(--color-text-muted); }
.pub__body {
  margin: 0;
  font-family: var(--font-serif);
  font-size: 15.5px;
  line-height: 1.65;
  white-space: pre-wrap;
}
.pub__commit {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding-top: var(--space-3);
  border-top: 1px solid var(--color-border);
}
.pub__commit h2 {
  font-family: var(--font-sans);
  font-size: 12px;
  font-weight: 500;
  color: var(--color-text-muted);
  text-transform: uppercase;
  letter-spacing: 0.06em;
}
.pub__commit ol { margin: 0; padding-left: 20px; font-size: 15.5px; line-height: 1.6; }
.pub form { display: flex; flex-direction: column; gap: var(--space-2); }
.pub button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 44px;
  padding: 10px var(--space-3);
  border: 1px solid var(--color-primary);
  border-radius: 9999px;
  background: var(--color-primary);
  color: var(--color-on-primary);
  font: inherit;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
}
.pub button:hover {
  background: var(--color-primary-hover);
  border-color: var(--color-primary-hover);
}
.pub button:focus-visible { outline: 2px solid var(--color-primary-text); outline-offset: 2px; }
.pub__state {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: var(--space-4);
  background: var(--color-surface);
  border: 1px solid var(--color-card-border);
  border-radius: var(--radius-lg);
}
.pub__state p { margin: 0; font-size: 14.5px; line-height: 1.6; }
.pub__foot {
  margin: auto 0 0;
  padding-top: var(--space-3);
  border-top: 1px solid var(--color-border);
  font-size: 12px;
  line-height: 1.5;
  color: var(--color-text-muted);
}
"""


def _layout(title: str, body: str, *, description: str) -> str:
    """The one document every state shares: head metas, the embedded stylesheet, ``<main>``.

    ``description`` feeds ``og:description`` only — the caller passes a neutral sentence, never
    a note, so even a preview that reads ``og:*`` shows nothing sensitive.
    """
    return (
        "<!DOCTYPE html>\n"
        '<html lang="pt-BR">\n'
        "<head>\n"
        '<meta charset="utf-8">\n'
        '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
        '<meta name="robots" content="noindex, nofollow">\n'
        '<meta name="color-scheme" content="light dark">\n'
        f'<meta property="og:title" content="{escape(title)}">\n'
        f'<meta property="og:description" content="{escape(description)}">\n'
        f"<title>{escape(title)}</title>\n"
        f"<style>{PAGE_CSS}</style>\n"
        "</head>\n"
        "<body>\n"
        f'<main class="pub">\n{body}\n</main>\n'
        "</body>\n"
        "</html>\n"
    )


def _by(who: str) -> str:
    return f"De {escape(who.strip() or ANONYMOUS)}"


def gate_page(label: str, token: str, mode: str, *, created_at: datetime | None = None) -> str:
    """The neutral card of a live link: title, byline, one sentence and the ``Abrir resumo``
    form — built from the link's metadata only, never from the snapshot."""
    single = mode == "single_use"
    dated = (
        EYEBROW
        if created_at is None
        else f"{EYEBROW} · {format_short_date(created_at.isoformat())}"
    )
    sentence = GATE_SINGLE if single else GATE_HOURS24
    footer = GATE_FOOTER_SINGLE if single else GATE_FOOTER_HOURS24
    body = (
        "<header>\n"
        f'<p class="pub__eyebrow">{dated}</p>\n'
        f"<h1>{TITLE}</h1>\n"
        f'<p class="pub__by">{_by(label)}</p>\n'
        "</header>\n"
        f'<p class="pub__explain">{sentence}</p>\n'
        f'<form method="post" action="/s/{escape(token)}/open">'
        f'<button type="submit">{OPEN_BUTTON}</button></form>\n'
        f'<p class="pub__foot">{footer}</p>'
    )
    return _layout(TITLE, body, description=sentence)


def _note(note: ShareNote) -> str:
    """One note of the open summary: ``h2`` title, its date with its tags, the serif body."""
    meta = f"{note.date} · {', '.join(note.tags)}" if note.tags else note.date
    return (
        '<section class="pub__note">\n'
        f"<h2>{escape(note.title)}</h2>\n"
        f'<p class="pub__date">{escape(meta)}</p>\n'
        f'<p class="pub__body">{escape(note.body)}</p>\n'
        "</section>"
    )


def open_page(document: ShareDocument, footer: str) -> str:
    """The revealed snapshot: the opening note, one section per note, the commitments, a footer."""
    parts: list[str] = [
        "<header>\n"
        f'<p class="pub__eyebrow">{escape(document.subtitle)}</p>\n'
        f"<h1>{escape(document.title)}</h1>\n"
        f'<p class="pub__by">{_by(document.label)}</p>\n'
        "</header>",
    ]
    if document.intro:
        parts.append(f'<p class="pub__intro">{escape(document.intro)}</p>')
    parts.extend(_note(note) for note in document.notes)
    if document.commitments:
        items = "".join(f"<li>{escape(text)}</li>" for text in document.commitments)
        parts.append(
            '<section class="pub__commit">\n'
            f"<h2>{COMMITMENTS_TITLE}</h2>\n<ol>{items}</ol>\n"
            "</section>"
        )
    parts.append(f'<p class="pub__foot">{escape(footer)}</p>')
    return _layout(document.title, "\n".join(parts), description=OPEN_DESCRIPTION)


def open_footer(mode: str, expires_at: datetime | None) -> str:
    """The line under an open summary: a single-use link is done; a 24 h one says until when.

    The instant is printed in UTC: the server cannot know the therapist's time zone and the
    page carries no script to convert it, so it is labelled instead of guessed.
    """
    if mode == "single_use" or expires_at is None:
        return OPEN_FOOTER_SINGLE
    moment = f"{format_short_date(expires_at.isoformat())} às {expires_at:%H:%M} (UTC)"
    return f"Este link expira em {moment}. {SENT_BY_APP}"


def _state_page(heading: str, sentence: str) -> str:
    body = (
        f'<header>\n<p class="pub__eyebrow">{EYEBROW}</p>\n</header>\n'
        f'<div class="pub__state">\n<h1>{heading}</h1>\n<p>{sentence}</p>\n</div>\n'
        f'<p class="pub__foot">{SENT_BY_APP}</p>'
    )
    return _layout(heading, body, description=sentence)


def expired_page() -> str:
    return _state_page(*EXPIRED)


def consumed_page() -> str:
    return _state_page(*CONSUMED)


def revoked_page() -> str:
    return _state_page(*REVOKED)


def invalid_page() -> str:
    return _state_page(*INVALID)
