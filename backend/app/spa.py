"""Serve the built SPA from one uvicorn process.

Static files come from ``dist_dir``; any GET for a path without a file extension
that is not under ``/api`` or ``/s`` falls back to ``index.html`` so client-side routes
(``/login``, ``/sessions``, ``/settings``) work on a hard reload. ``/api/*`` paths
never receive the SPA: unknown API routes answer a JSON 404. ``/s/*`` is the public
share page's namespace (plan 05-04): its router answers every GET there, and the mount
itself never falls back to the app shell for it either.
"""

from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse, JSONResponse, Response
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.staticfiles import StaticFiles
from starlette.types import Scope

INDEX_HTML = "index.html"


class SPAStaticFiles(StaticFiles):
    """StaticFiles with an index.html fallback for extension-less client routes."""

    async def get_response(self, path: str, scope: Scope) -> Response:
        try:
            return await super().get_response(path, scope)
        except (StarletteHTTPException, FileNotFoundError):
            pass
        if path == "api" or path.startswith("api/") or path == "s" or path.startswith("s/"):
            return JSONResponse({"detail": "Not Found"}, status_code=404)
        method = scope.get("method", "GET")
        if method in ("GET", "HEAD") and "." not in Path(path).name:
            assert self.directory is not None
            return FileResponse(Path(self.directory) / INDEX_HTML)
        return JSONResponse({"detail": "Not Found"}, status_code=404)


def mount_spa(app: FastAPI, dist_dir: str) -> bool:
    """Mount the built SPA when ``dist_dir/index.html`` exists. Returns True when mounted."""
    index = Path(dist_dir) / INDEX_HTML
    if not index.is_file():
        return False
    app.mount("/", SPAStaticFiles(directory=str(dist_dir), html=True), name="spa")
    return True
