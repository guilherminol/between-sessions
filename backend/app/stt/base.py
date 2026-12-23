"""``STTProvider`` protocol, result and error types shared by every adapter (STT-01).

Adapters translate a provider failure into exactly one of these exceptions; the
service layer maps them to generic HTTP codes. No adapter ever includes a provider
response body in an exception message or log (T-02-02).
"""

from __future__ import annotations

from typing import Protocol, runtime_checkable

from fastapi import HTTPException, UploadFile, status
from pydantic import BaseModel

#: Containers the backend accepts from the phone (CAP-04) and forwards to the provider.
ALLOWED_MIMES: tuple[str, ...] = ("audio/webm", "audio/mp4", "audio/x-m4a", "audio/mpga")


def normalize_mime(mime: str) -> str:
    """Container type without parameters: `audio/webm;codecs=opus` → `audio/webm`.

    Browsers label recorded blobs with their codec parameters; providers and the allow-list only
    care about the container.
    """
    return mime.split(";", 1)[0].strip().lower()


#: Provider statuses that mean "this container is not acceptable" (STT-02 fallback).
REJECTED_STATUS_CODES: frozenset[int] = frozenset({400, 415, 422})

READ_CHUNK_BYTES = 1024 * 1024


class TranscriptionResult(BaseModel):
    """What every adapter returns: the text exactly as the provider produced it."""

    text: str
    model: str
    duration_ms: int | None = None


class ProviderError(Exception):
    """A provider call failed for a reason other than the container (5xx, network, bad key)."""

    def __init__(self, message: str, status_code: int | None = None) -> None:
        super().__init__(message)
        self.status_code = status_code


class ProviderRejected(ProviderError):
    """The provider refused the uploaded container (HTTP 400/415/422): convert and retry."""


class ProviderTimeout(ProviderError):
    """The provider did not answer in time (408/504 or a transport timeout)."""


def map_provider_status(status_code: int | None) -> ProviderError:
    """Turn a provider HTTP status into the one exception the service understands (T-02-02).

    The provider body is never copied into the message: only the status code travels.
    """
    if status_code in REJECTED_STATUS_CODES:
        return ProviderRejected("provider rejected the audio", status_code=status_code)
    if status_code in (408, 504):
        return ProviderTimeout("provider timed out", status_code=status_code)
    return ProviderError("provider error", status_code=status_code)


@runtime_checkable
class STTProvider(Protocol):
    """One method, four implementations (groq, openai, faster-whisper-local, fake)."""

    name: str
    model: str

    def transcribe(
        self, audio: bytes, *, mime: str, filename: str, language: str
    ) -> TranscriptionResult: ...


def read_up_to(upload: UploadFile, limit: int, chunk: int = READ_CHUNK_BYTES) -> bytes:
    """Stream an upload and stop with 413 as soon as ``limit`` bytes are crossed (Pitfall 6).

    Reads the spooled file in ``chunk``-sized pieces (``upload.file.read`` — blocking,
    called from a plain ``def`` route) so a 200 MB body never lands in memory whole.
    """
    parts: list[bytes] = []
    total = 0
    while True:
        data = upload.file.read(chunk)
        if not data:
            break
        total += len(data)
        if total > limit:
            raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "audio too large")
        parts.append(data)
    return b"".join(parts)
