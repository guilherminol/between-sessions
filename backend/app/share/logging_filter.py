"""Keep the uvicorn access log useful without ever writing a share token (D-13, R-9).

uvicorn's access log prints every request with its path — ``/s/<token>`` would put the only
secret of a share into the container log. ``RedactShareTokenFilter`` is a ``logging.Filter``
on the ``uvicorn.access`` logger that rewrites that path to ``/s/[redacted]`` (keeping what
follows it: ``/open``, a query string) and leaves every other line and every other record
shape untouched. ``install_access_log_filter`` puts it in place, once; ``app.main`` calls it
at import, so no request is logged before the filter is there.
"""

from __future__ import annotations

import logging
import re

ACCESS_LOGGER = "uvicorn.access"
REDACTED = "/s/[redacted]"
#: The path of a share link at the start of the logged target: ``/s/`` then the token, which
#: is URL-safe (no slash, no space, no ``?``). Anything after it (``/open``, ``?q=``) stays.
TOKEN_PATH = re.compile(r"^/s/[^/\s?]+")
#: uvicorn logs ``'%s - "%s %s HTTP/%s" %d' % (client, method, path, version, status)``.
ACCESS_ARGS = 5
PATH_ARG = 2


class RedactShareTokenFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        args = record.args
        if isinstance(args, tuple) and len(args) == ACCESS_ARGS:
            path = args[PATH_ARG]
            if isinstance(path, str):
                record.args = (
                    *args[:PATH_ARG],
                    TOKEN_PATH.sub(REDACTED, path),
                    *args[PATH_ARG + 1 :],
                )
        return True


def install_access_log_filter() -> RedactShareTokenFilter:
    """Attach the filter to ``uvicorn.access`` once; later calls return the instance in place."""
    access = logging.getLogger(ACCESS_LOGGER)
    for existing in access.filters:
        if isinstance(existing, RedactShareTokenFilter):
            return existing
    installed = RedactShareTokenFilter()
    access.addFilter(installed)
    return installed
