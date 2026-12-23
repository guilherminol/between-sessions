"""Authentication and authorization (owner-only access).

Plan 01-01 installs the skeleton dependency; plan 01-02 replaces it with the
real session check (password + passkey, opaque cookie session).
"""

from app.auth.dependencies import current_user

__all__ = ["current_user"]
