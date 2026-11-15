# backend/app/db/session.py
"""SQLAlchemy engine and session factory.

Uses a single SQLite file stored under ``backend/data/insurance.db``.
The engine enables WAL mode and enforces foreign‑key constraints –
both are required for correct concurrent reads/writes and for the
rules engine to rely on referential integrity.
"""

from pathlib import Path

from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.core.config import settings

# Resolve the SQLite file relative to the backend directory
DB_PATH = Path(__file__).resolve().parents[2] / "data" / "insurance.db"

# Ensure the ``data`` directory exists
DB_PATH.parent.mkdir(parents=True, exist_ok=True)

SQLITE_URL = f"sqlite+pysqlite:///{DB_PATH}?check_same_thread=False"

engine = create_engine(
    SQLITE_URL,
    echo=False,
    future=True,
    connect_args={"timeout": 30},
)

# Enable WAL mode & foreign‑key pragma on each new connection
@event.listens_for(engine, "connect")
def set_sqlite_pragma(dbapi_connection, connection_record):  # pragma: no cover
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA journal_mode=WAL;")
    cursor.execute("PRAGMA foreign_keys=ON;")
    cursor.close()

# Session factory – ``autocommit=False`` is the safe default
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False, future=True)

def get_db():
    """FastAPI dependency that yields a SQLAlchemy session.

    Usage::
        def endpoint(db: Session = Depends(get_db)):
            ...
    """
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

