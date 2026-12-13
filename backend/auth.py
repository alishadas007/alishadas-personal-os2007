"""Authentication utilities: password hashing and signed bearer tokens."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
import time

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.config import SECRET_KEY, TOKEN_TTL_SECONDS
from backend.database import get_db
from backend.models import User

_bearer_scheme = HTTPBearer(auto_error=False)
_PBKDF2_ITERATIONS = 120_000


def hash_password(password: str) -> str:
    """Hash a plaintext password using PBKDF2-HMAC-SHA256 with a random salt."""
    salt = secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), _PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${_PBKDF2_ITERATIONS}${salt}${digest.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a plaintext password against a stored PBKDF2 hash."""
    try:
        scheme, iterations_str, salt, expected_hex = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        digest = hashlib.pbkdf2_hmac(
            "sha256", password.encode("utf-8"), salt.encode("utf-8"), int(iterations_str)
        )
        return hmac.compare_digest(digest.hex(), expected_hex)
    except (ValueError, TypeError):
        return False


def create_access_token(user: User) -> str:
    """Create a signed HMAC-SHA256 token containing user ID, role, email, name, and expiration."""
    payload = {
        "sub": user.id,
        "role": user.role,
        "email": user.email,
        "name": user.name,
        "exp": int(time.time()) + TOKEN_TTL_SECONDS,
    }
    payload_bytes = json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
    payload_b64 = base64.urlsafe_b64encode(payload_bytes).decode("ascii").rstrip("=")
    signature = hmac.new(SECRET_KEY.encode("utf-8"), payload_b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{payload_b64}.{signature}"


def decode_access_token(token: str) -> dict:
    """Validate token signature and expiry, returning decoded payload."""
    try:
        payload_b64, signature = token.split(".", 1)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token format") from exc

    expected_sig = hmac.new(SECRET_KEY.encode("utf-8"), payload_b64.encode("ascii"), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(signature, expected_sig):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid token signature")

    padding = "=" * (-len(payload_b64) % 4)
    try:
        payload = json.loads(base64.urlsafe_b64decode(payload_b64 + padding).decode("utf-8"))
    except (ValueError, json.JSONDecodeError) as exc:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Corrupted token payload") from exc

    if int(payload.get("exp", 0)) < int(time.time()):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Token expired")

    return payload


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Resolve and return the authenticated User from the Bearer token."""
    if not credentials or not credentials.credentials:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")

    payload = decode_access_token(credentials.credentials)
    email = str(payload.get("email", "")).strip().lower()
    user = db.scalar(select(User).where(User.email == email)) if email else None
    if not user and payload.get("sub") is not None:
        candidate = db.get(User, int(payload["sub"]))
        if candidate and (not email or candidate.email == email):
            user = candidate

    # On Vercel without an external DATABASE_URL, each serverless container has its own
    # ephemeral /tmp SQLite file. Rehydrate verified signed-token users so requests
    # routed to a fresh container after sign-up/sign-in do not fail with "User not found".
    if not user and email and os.getenv("VERCEL") and not os.getenv("DATABASE_URL"):
        role = payload.get("role") if payload.get("role") in ("student", "teacher") else "student"
        name = str(payload.get("name") or email.split("@", 1)[0]).strip() or "Learner"
        rehydrated = User(
            name=name,
            email=email,
            role=role,
            password_hash=hash_password(secrets.token_urlsafe(24)),
        )
        db.add(rehydrated)
        try:
            db.commit()
            db.refresh(rehydrated)
            user = rehydrated
        except IntegrityError:
            db.rollback()
            user = db.scalar(select(User).where(User.email == email))

    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="User not found")
    return user


def require_teacher(current_user: User = Depends(get_current_user)) -> User:
    """Ensure the authenticated user has teacher role."""
    if current_user.role != "teacher":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Teacher privileges required")
    return current_user
