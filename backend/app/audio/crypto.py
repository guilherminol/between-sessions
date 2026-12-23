"""AES-256-GCM for kept audio with a key derived from ``DB_KEY`` through HKDF (D-02, PRV-03).

Domain separation (``info``) keeps the audio key unrelated to the database key, so one
secret in the Compose ``.env`` protects both. Each file gets a fresh 12-byte nonce; the
16-byte GCM tag travels appended to the ciphertext (never stored separately).
"""

from __future__ import annotations

import os

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

HKDF_SALT = b"between-sessions"
HKDF_INFO = b"between-sessions/audio/v1"
KEY_LENGTH = 32
NONCE_BYTES = 12
TAG_BYTES = 16


def derive_audio_key(db_key_hex: str) -> bytes:
    """HKDF-SHA256 over the raw DB key bytes: deterministic for a key, unrelated to it."""
    return HKDF(
        algorithm=hashes.SHA256(), length=KEY_LENGTH, salt=HKDF_SALT, info=HKDF_INFO
    ).derive(bytes.fromhex(db_key_hex))


def file_aad(public_id_bytes: bytes) -> bytes:
    """Bind a ciphertext to its file id so files cannot be swapped between rows."""
    return HKDF_INFO + b":" + public_id_bytes


def encrypt_file(key: bytes, plaintext: bytes, aad: bytes) -> tuple[bytes, bytes]:
    """Return ``(nonce, ciphertext+tag)`` with a fresh random nonce per call."""
    nonce = os.urandom(NONCE_BYTES)  # NEVER reuse a nonce with the same key
    return nonce, AESGCM(key).encrypt(nonce, plaintext, aad)


def decrypt_file(key: bytes, nonce: bytes, ciphertext: bytes, aad: bytes) -> bytes:
    """Raise ``InvalidTag`` on any tampering or wrong key; otherwise the plaintext."""
    return AESGCM(key).decrypt(nonce, ciphertext, aad)
