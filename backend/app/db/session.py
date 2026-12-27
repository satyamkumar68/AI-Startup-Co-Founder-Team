from typing import AsyncGenerator, Optional
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, Session
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession, async_sessionmaker

from backend.app.core.config import settings
from backend.app.models.db import Base


# Async database engine & session (for FastAPI & async operations)
async_engine = create_async_engine(
    settings.DATABASE_URL,
    echo=settings.DEBUG,
    future=True,
    pool_pre_ping=True
)

AsyncSessionLocal = async_sessionmaker(
    bind=async_engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autocommit=False,
    autoflush=False
)


# Synchronous engine & session (for Celery/RQ workers, Alembic, or migrations)
sync_engine = create_engine(
    settings.DATABASE_SYNC_URL,
    echo=False,
    pool_pre_ping=True
)

SyncSessionLocal = sessionmaker(
    bind=sync_engine,
    autocommit=False,
    autoflush=False,
    class_=Session
)


async def get_async_db() -> AsyncGenerator[Optional[AsyncSession], None]:
    """Dependency for obtaining an asynchronous database session with safe fallback."""
    session = None
    try:
        session = AsyncSessionLocal()
    except Exception:
        # Fall back gracefully to None if DB engine initialization fails
        yield None
        return

    try:
        yield session
    finally:
        await session.close()


def get_sync_db():
    """Yield a synchronous database session with cleanup."""
    db = SyncSessionLocal()
    try:
        yield db
    finally:
        db.close()


async def init_db() -> None:
    """Create all tables asynchronously (used for local setup or testing)."""
    from sqlalchemy import text
    async with async_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    if async_engine.dialect.name == "sqlite":
        async with async_engine.connect() as check_conn:
            user_cols = await check_conn.execute(text("PRAGMA table_info(users)"))
            col_names = {r[1] for r in user_cols.fetchall()}
            if col_names and "password_hash" not in col_names:
                await check_conn.execute(text("ALTER TABLE users ADD COLUMN password_hash TEXT"))
                await check_conn.commit()

            res = await check_conn.execute(
                text("SELECT sql FROM sqlite_master WHERE type='table' AND name='runs'")
            )
            row = res.fetchone()
            needs_migration = bool(row and row[0] and "awaiting_approval" not in row[0])

        if needs_migration:
            # PRAGMA foreign_keys must be changed outside any open transaction on SQLite
            async with async_engine.connect() as pragma_conn:
                autocommit_conn = await pragma_conn.execution_options(isolation_level="AUTOCOMMIT")
                await autocommit_conn.execute(text("PRAGMA foreign_keys=OFF"))
                try:
                    async with pragma_conn.begin():
                        await pragma_conn.execute(text("DROP TABLE IF EXISTS runs_migrated"))
                        await pragma_conn.execute(text(
                            "CREATE TABLE runs_migrated ("
                            "id CHAR(36) NOT NULL PRIMARY KEY, "
                            "user_id CHAR(36) REFERENCES users(id) ON DELETE SET NULL, "
                            "idea TEXT NOT NULL, "
                            "status VARCHAR(32) NOT NULL CONSTRAINT ck_runs_status CHECK (status IN ("
                            "'queued','running','awaiting_approval','completed','failed','cancelled','needs_review','budget_exceeded'"
                            ")), "
                            "options JSON, "
                            "total_tokens INTEGER, "
                            "total_cost_usd NUMERIC(8, 4), "
                            "created_at DATETIME NOT NULL, "
                            "completed_at DATETIME)"
                        ))
                        await pragma_conn.execute(text(
                            "INSERT INTO runs_migrated SELECT id, user_id, idea, status, options, "
                            "total_tokens, total_cost_usd, created_at, completed_at FROM runs"
                        ))
                        await pragma_conn.execute(text("DROP TABLE runs"))
                        await pragma_conn.execute(text("ALTER TABLE runs_migrated RENAME TO runs"))
                        await pragma_conn.execute(text("CREATE INDEX IF NOT EXISTS idx_runs_user_created ON runs (user_id, created_at)"))
                finally:
                    await autocommit_conn.execute(text("PRAGMA foreign_keys=ON"))
