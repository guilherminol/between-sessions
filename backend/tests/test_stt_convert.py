"""ffmpeg fallback (STT-02, D-05): fixed argv, audio through stdin only, TMPDIR=/tmp."""

from __future__ import annotations

import shutil
import subprocess

import pytest

from app.stt import convert
from tests.conftest import wav_bytes


class _Run:
    def __init__(self, returncode: int = 0, stdout: bytes = b"fLaCconverted") -> None:
        self.returncode = returncode
        self.stdout = stdout
        self.calls: list[subprocess.CompletedProcess[bytes] | dict[str, object]] = []

    def __call__(self, *args: object, **kwargs: object) -> subprocess.CompletedProcess[bytes]:
        self.calls.append({"args": args, "kwargs": kwargs})
        return subprocess.CompletedProcess(
            args=args[0], returncode=self.returncode, stdout=self.stdout, stderr=b""
        )


def test_to_flac_uses_the_fixed_argv_with_audio_on_stdin(monkeypatch: pytest.MonkeyPatch) -> None:
    run = _Run()
    monkeypatch.setattr(convert.subprocess, "run", run)
    data = wav_bytes(1)
    assert convert.to_flac(data, ffmpeg_bin="/usr/bin/ffmpeg") == b"fLaCconverted"
    call = run.calls[0]
    argv = call["args"][0]
    kwargs = call["kwargs"]
    assert argv[0] == "/usr/bin/ffmpeg"
    assert list(argv[1:]) == list(convert.FFMPEG_CMD)
    assert "pipe:0" in argv and "pipe:1" in argv and "-nostdin" not in argv
    for flag in ("-ar", "16000", "-ac", "1", "-map", "0:a", "-c:a", "flac"):
        assert flag in argv
    assert kwargs["input"] == data
    assert kwargs["env"]["TMPDIR"] == "/tmp"
    assert kwargs["timeout"] == 120 and kwargs["check"] is False


def test_to_flac_custom_tmp_dir_and_failures(monkeypatch: pytest.MonkeyPatch) -> None:
    run = _Run()
    monkeypatch.setattr(convert.subprocess, "run", run)
    convert.to_flac(b"x", tmp_dir="/scratch")
    assert run.calls[0]["kwargs"]["env"]["TMPDIR"] == "/scratch"
    monkeypatch.setattr(convert.subprocess, "run", _Run(returncode=1))
    with pytest.raises(convert.ConversionError):
        convert.to_flac(b"x")
    monkeypatch.setattr(convert.subprocess, "run", _Run(returncode=0, stdout=b""))
    with pytest.raises(convert.ConversionError):
        convert.to_flac(b"x")


def test_duration_seconds_parses_ffprobe_output(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(convert.shutil, "which", lambda bin: "/usr/bin/ffprobe")
    run = _Run(stdout=b"12.5\n")
    monkeypatch.setattr(convert.subprocess, "run", run)
    assert convert.duration_seconds(b"x") == 12.5
    argv = run.calls[0]["args"][0]
    assert argv[0] == "ffprobe" and "format=duration" in argv and "pipe:0" in argv
    monkeypatch.setattr(convert.subprocess, "run", _Run(stdout=b"not-a-number"))
    assert convert.duration_seconds(b"x") is None
    monkeypatch.setattr(convert.subprocess, "run", _Run(returncode=1))
    assert convert.duration_seconds(b"x") is None


def test_duration_seconds_without_ffprobe_or_on_timeout(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(convert.shutil, "which", lambda bin: None)
    assert convert.duration_seconds(b"x") is None
    monkeypatch.setattr(convert.shutil, "which", lambda bin: "/usr/bin/ffprobe")
    monkeypatch.setattr(convert, "ffprobe_available", lambda bin: True)

    def _boom(*a: object, **k: object) -> None:
        raise subprocess.TimeoutExpired(cmd="ffprobe", timeout=30)

    monkeypatch.setattr(convert.subprocess, "run", _boom)
    assert convert.duration_seconds(b"x") is None


def test_availability_reflects_the_path(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(
        convert.shutil, "which", lambda bin: "/bin/" + bin if bin == "ffmpeg" else None
    )
    assert convert.ffmpeg_available("ffmpeg") and not convert.ffprobe_available("ffprobe")


@pytest.mark.skipif(not shutil.which("ffmpeg"), reason="ffmpeg not installed on this host")
def test_real_conversion_of_a_wav_to_flac() -> None:
    out = convert.to_flac(wav_bytes(1))
    assert out[:4] == b"fLaC"
