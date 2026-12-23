"""Container fallback: ffmpeg to 16 kHz mono FLAC and ffprobe duration, through pipes only (D-05).

The audio never becomes a file on the read-only rootfs: it travels on stdin and the
FLAC comes back on stdout. ``TMPDIR=/tmp`` (tmpfs) is set for the subprocess in case
ffmpeg ever needs a scratch file. The argv is fixed — user data only enters through
the pipe (T-02-10).
"""

from __future__ import annotations

import os
import shutil
import subprocess

FFMPEG_CMD: tuple[str, ...] = (
    "-loglevel",
    "error",
    "-i",
    "pipe:0",
    "-ar",
    "16000",
    "-ac",
    "1",
    "-map",
    "0:a",
    "-c:a",
    "flac",
    "-f",
    "flac",
    "pipe:1",
)
FFPROBE_CMD: tuple[str, ...] = (
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=nw=1:nk=1",
    "pipe:0",
)
CONVERT_TIMEOUT_SECONDS = 120
PROBE_TIMEOUT_SECONDS = 30


class ConversionError(Exception):
    """ffmpeg could not decode/convert the audio (never includes the audio itself)."""

    def __init__(self, returncode: int | None) -> None:
        super().__init__(f"ffmpeg exited with {returncode}")
        self.returncode = returncode


def ffmpeg_available(ffmpeg_bin: str) -> bool:
    return shutil.which(ffmpeg_bin) is not None


def ffprobe_available(ffprobe_bin: str) -> bool:
    return shutil.which(ffprobe_bin) is not None


def to_flac(data: bytes, *, tmp_dir: str = "/tmp", ffmpeg_bin: str = "ffmpeg") -> bytes:
    """Convert ``data`` to FLAC through a fixed argv; the bytes ride on stdin/stdout."""
    env = {**os.environ, "TMPDIR": tmp_dir}
    proc = subprocess.run(  # noqa: S603 — fixed argv, data via pipe only
        [ffmpeg_bin, *FFMPEG_CMD],
        input=data,
        capture_output=True,
        env=env,
        timeout=CONVERT_TIMEOUT_SECONDS,
        check=False,
    )
    if proc.returncode != 0 or not proc.stdout:
        raise ConversionError(proc.returncode)
    return proc.stdout


def duration_seconds(data: bytes, ffprobe_bin: str = "ffprobe") -> float | None:
    """Duration of the first stream in seconds, or ``None`` when it cannot be measured."""
    if not ffprobe_available(ffprobe_bin):
        return None
    try:
        proc = subprocess.run(  # noqa: S603 — fixed argv, data via pipe only
            [ffprobe_bin, *FFPROBE_CMD],
            input=data,
            capture_output=True,
            timeout=PROBE_TIMEOUT_SECONDS,
            check=False,
        )
    except (subprocess.TimeoutExpired, OSError):
        return None
    if proc.returncode != 0:
        return None
    try:
        return float(proc.stdout.decode("utf-8", "replace").strip())
    except ValueError:
        return None
