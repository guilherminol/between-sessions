"""faster-whisper adapter (optional extra ``local-stt``) — 100% offline for self-hosters (D-06).

``faster_whisper`` is imported only inside this module's functions, so the default image
(which does not install the extra) imports the factory without failing. The model loads
once per ``(model, threads, download_root)`` and is reused across requests; audio bytes
are decoded by PyAV inside faster-whisper (webm and mp4 both work).
"""

from __future__ import annotations

import io
import logging
import threading
from pathlib import Path
from typing import Any

from app.stt.base import ProviderError, TranscriptionResult

logger = logging.getLogger("between_sessions.stt.local")
BEAM_SIZE = 5
_model_cache: dict[tuple[str, int, str], Any] = {}
_cache_lock = threading.Lock()


class FasterWhisperProvider:
    name = "faster-whisper-local"

    def __init__(self, model_name: str, threads: int, download_root: str) -> None:
        self.model = model_name
        self._threads = threads
        self._download_root = download_root

    def _load(self) -> Any:
        try:
            import faster_whisper  # optional extra: ImportError means "not installed"
        except ImportError as exc:
            raise ProviderError("local-stt extra not installed") from exc
        key = (self.model, self._threads, self._download_root)
        with _cache_lock:
            model = _model_cache.get(key)
            if model is None:
                Path(self._download_root).mkdir(parents=True, exist_ok=True)
                try:
                    model = faster_whisper.WhisperModel(
                        self.model,
                        device="cpu",
                        compute_type="int8",
                        cpu_threads=self._threads,
                        download_root=self._download_root,
                    )
                except Exception as exc:  # download or CTranslate2 failure
                    logger.warning("faster-whisper model load failed (%s)", type(exc).__name__)
                    raise ProviderError("local model could not be loaded") from exc
                _model_cache[key] = model
            return model

    def transcribe(
        self, audio: bytes, *, mime: str, filename: str, language: str
    ) -> TranscriptionResult:
        model = self._load()
        try:
            segments, info = model.transcribe(
                io.BytesIO(audio), language=language, beam_size=BEAM_SIZE
            )
            text = "".join(segment.text for segment in segments)
            duration_ms = round(info.duration * 1000) if info and info.duration else None
        except Exception as exc:
            logger.warning("faster-whisper transcription failed (%s)", type(exc).__name__)
            raise ProviderError("local transcription failed") from exc
        return TranscriptionResult(text=text, model=self.model, duration_ms=duration_ms)


def reset_model_cache_for_tests() -> None:
    with _cache_lock:
        _model_cache.clear()
