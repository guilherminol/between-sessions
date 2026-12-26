"""Phase 5 public share page, logging (ACC-02, D-13, R-9): the token never reaches a log line.

uvicorn's access log prints every request with its path — ``/s/<token>`` would leak the only
secret of a share into the container log. A ``logging.Filter`` on ``uvicorn.access`` rewrites
that path to ``/s/[redacted]`` and leaves every other line untouched; ``app.main`` installs it
at import, so the owner keeps a useful access log without ever reading a token.
"""

from __future__ import annotations

import importlib
import logging
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

TOKEN = "abcdefghijklmnopqrstuvwxyz0123456789ABCDEFG"
REDACTED = "/s/[redacted]"
#: uvicorn logs the access line with five args — client, method, path (with query), the
#: protocol, the status (``uvicorn/protocols/http/h11_impl.py``) — rendered as below.
ACCESS_FORMAT = '%s - "%s %s %s" %d'


def _access_record(path: str, method: str = "GET", status: int = 200) -> logging.LogRecord:
    """A record exactly as ``logging.getLogger("uvicorn.access").info(...)`` creates it."""
    return logging.LogRecord(
        "uvicorn.access",
        logging.INFO,
        __file__,
        1,
        ACCESS_FORMAT,
        ("127.0.0.1:1", method, path, "HTTP/1.1", status),
        None,
    )


def test_access_log_line_redacts_the_share_token() -> None:
    from app.share.logging_filter import RedactShareTokenFilter

    record = _access_record(f"/s/{TOKEN}")
    assert RedactShareTokenFilter().filter(record) is True  # the line is still emitted
    assert record.getMessage() == '127.0.0.1:1 - "GET /s/[redacted] HTTP/1.1" 200'
    assert record.args[2] == REDACTED
    assert TOKEN not in record.getMessage()


def test_access_log_filter_keeps_the_rest_of_the_line_and_other_paths() -> None:
    from app.share.logging_filter import RedactShareTokenFilter

    redact = RedactShareTokenFilter()
    # The suffix after the token survives: the owner still sees an open and a query string.
    record = _access_record(f"/s/{TOKEN}/open", method="POST")
    assert redact.filter(record)
    assert record.getMessage() == '127.0.0.1:1 - "POST /s/[redacted]/open HTTP/1.1" 200'
    record = _access_record(f"/s/{TOKEN}?from=whatsapp", status=304)
    assert redact.filter(record)
    assert record.getMessage() == '127.0.0.1:1 - "GET /s/[redacted]?from=whatsapp HTTP/1.1" 304'
    # Anything that is not a share path is untouched, byte for byte.
    for path in ("/api/notes", "/api/shares", "/", "/login", "/s", "/static/s/x.png", "/ss/abc"):
        record = _access_record(path)
        assert redact.filter(record)
        assert record.getMessage() == f'127.0.0.1:1 - "GET {path} HTTP/1.1" 200', path


def test_access_log_filter_leaves_records_it_does_not_shape_check_alone() -> None:
    from app.share.logging_filter import RedactShareTokenFilter

    redact = RedactShareTokenFilter()
    # The application's own lines (other arg shapes) are never rewritten. A mapping is what
    # LogRecord keeps of a single dict argument, as ``logger.info(msg, {"event": …})`` passes it.
    shaped = logging.LogRecord(
        "between_sessions",
        logging.INFO,
        __file__,
        1,
        "share_opened id=%d mode=%s",
        (7, "hours24"),
        None,
    )
    assert redact.filter(shaped) and shaped.getMessage() == "share_opened id=7 mode=hours24"
    keyword = logging.LogRecord(
        "between_sessions",
        logging.INFO,
        __file__,
        1,
        "share %(event)s",
        ({"event": "opened"},),
        None,
    )
    assert keyword.args == {"event": "opened"}
    assert redact.filter(keyword) and keyword.getMessage() == "share opened"
    plain = logging.LogRecord("uvicorn.access", logging.INFO, __file__, 1, "started", None, None)
    assert redact.filter(plain) and plain.getMessage() == "started"
    five = logging.LogRecord(
        "uvicorn.access", logging.INFO, __file__, 1, "%s %s %s %s %s", ("a", "b", 3, "d", "e"), None
    )
    assert redact.filter(five) and five.getMessage() == "a b 3 d e"


def test_installed_filter_redacts_what_caplog_sees_from_the_access_logger(
    caplog: pytest.LogCaptureFixture,
) -> None:
    from app.share.logging_filter import install_access_log_filter

    install_access_log_filter()
    with caplog.at_level(logging.INFO, logger="uvicorn.access"):
        logging.getLogger("uvicorn.access").info(
            ACCESS_FORMAT, "127.0.0.1:1", "GET", f"/s/{TOKEN}", "HTTP/1.1", 200
        )
        logging.getLogger("uvicorn.access").info(
            ACCESS_FORMAT, "127.0.0.1:1", "POST", f"/s/{TOKEN}/open", "HTTP/1.1", 200
        )
        logging.getLogger("uvicorn.access").info(
            ACCESS_FORMAT, "127.0.0.1:2", "GET", "/api/notes", "HTTP/1.1", 200
        )
    lines = [record.getMessage() for record in caplog.records]
    assert lines == [
        '127.0.0.1:1 - "GET /s/[redacted] HTTP/1.1" 200',
        '127.0.0.1:1 - "POST /s/[redacted]/open HTTP/1.1" 200',
        '127.0.0.1:2 - "GET /api/notes HTTP/1.1" 200',
    ]
    assert TOKEN not in caplog.text


def test_install_access_log_filter_is_idempotent() -> None:
    from app.share.logging_filter import RedactShareTokenFilter, install_access_log_filter

    first = install_access_log_filter()
    second = install_access_log_filter()
    assert first is second
    installed = [
        f
        for f in logging.getLogger("uvicorn.access").filters
        if isinstance(f, RedactShareTokenFilter)
    ]
    assert installed == [first]


def test_app_main_installs_the_filter_at_import() -> None:
    from app.share.logging_filter import RedactShareTokenFilter

    importlib.import_module("app.main")  # idempotent: the module is already loaded by conftest
    assert any(
        isinstance(f, RedactShareTokenFilter) for f in logging.getLogger("uvicorn.access").filters
    )
    main_py = Path(__file__).resolve().parent.parent / "app" / "main.py"
    source = main_py.read_text(encoding="utf-8")
    # Module level (not inside create_app): the filter is in place before any request.
    assert "\ninstall_access_log_filter()\n" in source
    assert "from app.share.logging_filter import install_access_log_filter" in source


def test_a_share_request_never_reaches_the_log_with_its_token(
    client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    """End to end through TestClient: the access-style line of a /s/ request is redacted and the
    application log carries ids and counts only (D-13)."""
    from app.share.logging_filter import RedactShareTokenFilter

    caplog.set_level(logging.INFO, logger="between_sessions")
    caplog.set_level(logging.INFO, logger="uvicorn.access")
    res = client.post(
        "/api/notes",
        json={
            "body": "Nota\nCorpo privado da nota.",
            "client_id": "11111111-1111-1114-8111-111111111111",
            "occurred_at": "2026-12-26T10:00:00-03:00",
        },
    )
    assert res.status_code == 201, res.text
    created = client.post("/api/shares", json={"note_ids": [res.json()["id"]], "mode": "hours24"})
    assert created.status_code == 201, created.text
    token: str = created.json()["url"].rsplit("/s/", 1)[1]
    assert client.get(f"/s/{token}").status_code == 200
    # The line uvicorn would write for that request, as the filters installed on the logger
    # (by app.main at import) leave it.
    record = _access_record(f"/s/{token}")
    assert any(
        isinstance(f, RedactShareTokenFilter) for f in logging.getLogger("uvicorn.access").filters
    )
    for f in logging.getLogger("uvicorn.access").filters:
        f.filter(record)
    assert record.getMessage() == '127.0.0.1:1 - "GET /s/[redacted] HTTP/1.1" 200'
    assert token not in caplog.text and "Corpo privado da nota." not in caplog.text
