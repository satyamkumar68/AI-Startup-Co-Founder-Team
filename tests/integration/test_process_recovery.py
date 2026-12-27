"""Exercise abrupt exit in a dedicated subprocess using a private SQLite file."""
import os
from pathlib import Path
import subprocess
import sys
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from backend.app import worker
from backend.app.models.db import Run, RunLease, AgentOutput
from test_run_lifecycle import store  # reuse isolated session fixture


CHILD = """
import asyncio, os, sys
from sqlalchemy import event
from sqlalchemy.orm import Session
from backend.app import worker

async def main():
    key, phase = sys.argv[1:]
    assert await worker._transition(key, ('queued',), 'running')
    if phase == 'research':
        os._exit(73)
    if phase == 'approval':
        assert await worker._transition(key, ('running',), 'awaiting_approval')
        os._exit(73)

    @event.listens_for(Session, 'before_commit')
    def interrupt(session):
        session.flush()
        os._exit(73)

    await worker._persist_and_broadcast_run_completion(
        key, dict(status='completed', market={'risks': ['example']}, scores={}), {}, None)

asyncio.run(main())
"""


@pytest.mark.asyncio
@pytest.mark.parametrize("phase", ["research", "approval", "final_write"])
async def test_crashed_worker_never_replays_or_commits_partial_completion(store, phase):
    key, sessions = store
    db_path = Path(sessions.kw["bind"].url.database).resolve().as_posix()
    env = dict(os.environ, DATABASE_URL="sqlite+aiosqlite:///" + db_path,
               DATABASE_SYNC_URL="sqlite:///" + db_path, TESTING="true", ENVIRONMENT="testing")
    child = subprocess.run([sys.executable, "-c", CHILD, key, phase], env=env,
                           capture_output=True, text=True, timeout=90)
    assert child.returncode == 73, child.stderr
    uid = uuid.UUID(key)
    async with sessions.begin() as db:
        record = await db.get(Run, uid)
        lease = await db.get(RunLease, uid)
        assert record.completed_at is None
        assert not (await db.scalars(select(AgentOutput))).all()
        if phase == "approval":
            assert record.status == "awaiting_approval" and lease is None
            return
        assert record.status == "running" and lease
        lease.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
    error = worker._failure(TimeoutError(), "worker", key)
    assert await worker.stop_run(key, error=error, expired=True)
    assert not await worker._transition(key, ("queued",), "running")
    async with sessions() as db:
        assert (await db.get(Run, uid)).status == "failed"
        assert await db.get(RunLease, uid) is None
