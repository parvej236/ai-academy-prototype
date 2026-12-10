"""Passwords, tokens and one-time codes.

- Passwords: Argon2id (argon2-cffi defaults), rehashed when parameters change.
- Access token: short-lived JWT (HS256) carrying the user id and session id.
  Permissions are read from the database on each request, so role changes apply at once.
- Refresh token: opaque random string; only its SHA-256 is stored, rotated on use.
- One-time codes: 6 digits, stored as an HMAC so a database leak doesn't reveal them.
"""

import hashlib
import hmac
import secrets
from datetime import UTC, datetime, timedelta
from uuid import UUID

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

from app.core.config import settings

_hasher = PasswordHasher()
ALGORITHM = "HS256"


def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, hashed: str | None) -> bool:
    if not hashed:
        return False
    try:
        return _hasher.verify(hashed, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def needs_rehash(hashed: str) -> bool:
    return _hasher.check_needs_rehash(hashed)


# Spend the same time on unknown accounts as on wrong passwords, so login
# timing doesn't reveal which emails are registered.
_DUMMY_HASH = _hasher.hash(secrets.token_hex(16))


def burn_time() -> None:
    verify_password("x", _DUMMY_HASH)


def now() -> datetime:
    return datetime.now(UTC)


def create_access_token(user_id: UUID, session_id: UUID) -> str:
    issued = now()
    payload = {
        "sub": str(user_id),
        "sid": str(session_id),
        "typ": "access",
        "iat": issued,
        "exp": issued + timedelta(minutes=settings.ACCESS_TOKEN_MINUTES),
    }
    return jwt.encode(payload, settings.JWT_SECRET, algorithm=ALGORITHM)


def decode_access_token(token: str) -> dict:
    data = jwt.decode(token, settings.JWT_SECRET, algorithms=[ALGORITHM], options={"require": ["exp", "sub", "sid"]})
    if data.get("typ") != "access":
        raise jwt.InvalidTokenError("wrong token type")
    return data


def new_refresh_token() -> str:
    return secrets.token_urlsafe(48)


def sha256(value: str) -> str:
    return hashlib.sha256(value.encode()).hexdigest()


def new_otp() -> str:
    return f"{secrets.randbelow(1_000_000):06d}"


def otp_hash(code: str, purpose: str, user_id: UUID) -> str:
    msg = f"{purpose}:{user_id}:{code}".encode()
    return hmac.new(settings.JWT_SECRET.encode(), msg, hashlib.sha256).hexdigest()


def same(a: str, b: str) -> bool:
    return hmac.compare_digest(a, b)
