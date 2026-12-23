"""Server-side WebAuthn ceremonies with py_webauthn (passkey-first).

Registration requires a platform authenticator, a resident key and user verification;
authentication uses discoverable credentials (empty allow list). Every verification
uses ``expected_origin`` / ``expected_rp_id`` from the environment (Pitfall 3).
"""

from __future__ import annotations

from typing import Any

from webauthn import (
    generate_authentication_options,
    generate_registration_options,
    options_to_json,
    verify_authentication_response,
    verify_registration_response,
)
from webauthn.helpers.exceptions import InvalidAuthenticationResponse, InvalidRegistrationResponse
from webauthn.helpers.structs import (
    AuthenticatorAttachment,
    AuthenticatorSelectionCriteria,
    PublicKeyCredentialDescriptor,
    ResidentKeyRequirement,
    UserVerificationRequirement,
)

from app.config import Settings
from app.models import Credential, User

__all__ = [
    "CloneDetected",
    "InvalidAuthenticationResponse",
    "InvalidRegistrationResponse",
    "authentication_options",
    "registration_options",
    "verify_authentication",
    "verify_registration",
]


class CloneDetected(Exception):
    """The authenticator's signature counter did not advance (possible cloned credential)."""


def registration_options(
    user: User, credentials: list[Credential], settings: Settings
) -> tuple[str, bytes]:
    options = generate_registration_options(
        rp_id=settings.rp_id,
        rp_name=settings.app_name,
        user_id=bytes(user.webauthn_user_id or b""),
        user_name=user.username,
        user_display_name=settings.app_name,
        authenticator_selection=AuthenticatorSelectionCriteria(
            authenticator_attachment=AuthenticatorAttachment.PLATFORM,
            resident_key=ResidentKeyRequirement.REQUIRED,
            user_verification=UserVerificationRequirement.REQUIRED,
        ),
        exclude_credentials=[
            PublicKeyCredentialDescriptor(id=bytes(c.credential_id)) for c in credentials
        ],
    )
    return options_to_json(options), options.challenge


def verify_registration(
    payload: dict[str, Any], challenge: bytes, settings: Settings
) -> Any:  # VerifiedRegistration
    return verify_registration_response(
        credential=payload,
        expected_challenge=challenge,
        expected_origin=settings.app_origin,
        expected_rp_id=settings.rp_id,
        require_user_verification=True,
    )


def authentication_options(settings: Settings) -> tuple[str, bytes]:
    options = generate_authentication_options(
        rp_id=settings.rp_id,
        allow_credentials=[],
        user_verification=UserVerificationRequirement.REQUIRED,
    )
    return options_to_json(options), options.challenge


def verify_authentication(
    payload: dict[str, Any], challenge: bytes, credential: Credential, settings: Settings
) -> int:
    """Returns the new signature count; raises CloneDetected when the counter did not advance."""
    result = verify_authentication_response(
        credential=payload,
        expected_challenge=challenge,
        expected_origin=settings.app_origin,
        expected_rp_id=settings.rp_id,
        credential_public_key=bytes(credential.public_key),
        credential_current_sign_count=int(credential.sign_count),
        require_user_verification=True,
    )
    new_count = int(result.new_sign_count)
    if credential.sign_count != 0 and new_count <= credential.sign_count:
        raise CloneDetected
    return new_count
