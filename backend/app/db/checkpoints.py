"""Async LangGraph saver for a single, flat workflow per database run."""
import asyncio
from base64 import b64encode, b64decode

from langgraph.checkpoint.base import BaseCheckpointSaver, CheckpointTuple, WRITES_IDX_MAP
from sqlalchemy import select

from backend.app.models.db import RunCheckpoint


class RunSaver(BaseCheckpointSaver):
    def __init__(self, run_id, sessions):
        super().__init__()
        self.run_id = run_id
        self.sessions = sessions
        self.lock = asyncio.Lock()

    def _check(self, config):
        cfg = config["configurable"]
        if cfg["thread_id"] != self.run_id or cfg.get("checkpoint_ns"):
            raise ValueError("Checkpoint outside run scope")
        return cfg.get("checkpoint_id")

    def _config(self, key):
        return {"configurable": {"thread_id": self.run_id, "checkpoint_ns": "", "checkpoint_id": key}}

    def _encode(self, value):
        kind, data = self.serde.dumps_typed(value)
        return [kind, b64encode(data).decode("ascii")]

    def _decode(self, value):
        return self.serde.loads_typed((value[0], b64decode(value[1])))

    async def aget_tuple(self, config):
        key = self._check(config)
        query = select(RunCheckpoint).where(RunCheckpoint.run_id == self.run_id)
        if key:
            query = query.where(RunCheckpoint.checkpoint_id == key)
        async with self.sessions() as db:
            row = await db.scalar(query.order_by(RunCheckpoint.checkpoint_id.desc()).limit(1))
            if not row or not row.payload:
                return None
            if row.graph_version != 1:
                raise ValueError("Incompatible workflow version")
            data = row.payload
            return CheckpointTuple(
                config=self._config(row.checkpoint_id),
                checkpoint=self._decode(data["state"]),
                metadata=self._decode(data["metadata"]),
                parent_config=self._config(data["parent"]) if data["parent"] else None,
                pending_writes=[(task, channel, self._decode(value))
                                for task, channel, value in (row.writes or {}).values()],
            )

    async def _save(self, key, payload=None, writes=None):
        async with self.lock, self.sessions.begin() as db:
            row = await db.get(RunCheckpoint, (self.run_id, key))
            if row is None:
                row = RunCheckpoint(run_id=self.run_id, checkpoint_id=key)
                db.add(row)
            if payload:
                row.payload = payload
            if writes:
                row.writes = {**(row.writes or {}), **writes}

    async def aput(self, config, checkpoint, metadata, new_versions):
        parent = self._check(config)
        await self._save(checkpoint["id"], payload={
            "parent": parent, "state": self._encode(checkpoint), "metadata": self._encode(metadata)
        })
        return self._config(checkpoint["id"])

    async def aput_writes(self, config, writes, task_id, task_path=""):
        key = self._check(config)
        entries = {
            f"{task_id}:{WRITES_IDX_MAP.get(channel, i)}": [task_id, channel, self._encode(value)]
            for i, (channel, value) in enumerate(writes)
            if channel != "__error__"  # Raw provider errors can contain sensitive data.
        }
        if entries:
            await self._save(key, writes=entries)
