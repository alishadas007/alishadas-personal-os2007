"""Database connection and session management."""

from __future__ import annotations

import threading
from collections.abc import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from backend.config import DATABASE_URL


class Base(DeclarativeBase):
    """Base declarative class for all ORM models."""


def _normalize_database_url(database_url: str) -> str:
    if database_url.startswith("postgres://"):
        return database_url.replace("postgres://", "postgresql://", 1)
    return database_url


def _build_engine(database_url: str):
    normalized_url = _normalize_database_url(database_url)
    connect_args = {"check_same_thread": False} if normalized_url.startswith("sqlite") else {}
    eng = create_engine(normalized_url, connect_args=connect_args, future=True)

    if normalized_url.startswith("sqlite"):
        @event.listens_for(eng, "connect")
        def _enable_sqlite_fk(dbapi_connection, _connection_record):
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

    return eng


engine = _build_engine(DATABASE_URL)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)

_init_lock = threading.Lock()
_is_initialized = False


def ensure_db_initialized() -> None:
    """Create tables and seed curriculum idempotently (safe for serverless cold starts)."""
    global _is_initialized
    if _is_initialized:
        return
    with _init_lock:
        if _is_initialized:
            return
        import backend.models  # noqa: F401
        from backend.seed import seed_database

        Base.metadata.create_all(bind=engine)
        with SessionLocal() as db:
            seed_database(db)
        _is_initialized = True


def get_db() -> Generator[Session, None, None]:
    """Yield a SQLAlchemy session per FastAPI request."""
    ensure_db_initialized()
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
