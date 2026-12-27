from __future__ import annotations

import asyncio
import datetime as dt
import hashlib
import uuid
from typing import Any

from app.services.store import SessionRegistry, SourceStore

from app.engine.trims import ingest, report

_ROLES = ("meeting", "bom", "master", "plan")

IST = dt.timezone(dt.timedelta(hours=5, minutes=30))


def ist_today() -> dt.date:
    return dt.datetime.now(IST).date()


class EngineJob:
    def __init__(self, job_id: str) -> None:
        self.job_id = job_id
        self.status = "running"
        self.error: str | None = None


class TrimsEngineService:
    @classmethod
    def for_user(cls, user_id: str, sessions: SessionRegistry | None = None) -> TrimsEngineService:
        sessions = sessions or SourceStore.sessions
        store = SourceStore.for_user(user_id, sessions)
        with sessions.lock:
            if user_id not in sessions.engines:
                sessions.engines[user_id] = cls(store)
            return sessions.engines[user_id]

    def __init__(self, source_store: SourceStore) -> None:
        self._store = source_store
        self._version: tuple[str, str, str, str] | None = None
        self._data: dict[str, Any] | None = None
        self._snapshot: tuple | None = None
        self._as_of: dt.date | None = None
        self._error: str | None = None
        self._jobs: dict[str, EngineJob] = {}

    def version(self) -> tuple[str, str, str, str] | None:
        values: list[str] = []
        for role in _ROLES:
            snapshot = self._store.get(role)
            if snapshot is None or snapshot.data is None:
                return None
            values.append(hashlib.sha256(snapshot.data).hexdigest())
        return tuple(values)

    def _data_of(self, role: str) -> bytes:
        snapshot = self._store.get(role)
        if snapshot is None or snapshot.data is None:
            raise RuntimeError(f"missing input for role {role}")
        return snapshot.data

    def refresh(self) -> None:
        version = self.version()
        if version is None:
            raise RuntimeError("missing inputs for meeting, bom, master or plan")
        today = ist_today()
        if self._data is not None and self._version == version and self._as_of == today:
            return
        try:
            snapshot = ingest(
                self._data_of("meeting"),
                self._data_of("bom"),
                self._data_of("master"),
                self._data_of("plan"),
            )
            data = report(snapshot, as_of=today.isoformat(), forecast_weeks=1)
        except Exception as exc:
            self._error = str(exc)
            raise
        self._snapshot = snapshot
        self._version = version
        self._data = data
        self._as_of = today
        self._error = None

    def get_data(self) -> dict[str, Any] | None:
        return self._data

    def get_snapshot(self) -> tuple | None:
        return self._snapshot

    def status(self) -> dict[str, Any]:
        return {
            "version": self._version,
            "as_of": self._as_of.isoformat() if self._as_of else None,
            "data_available": self._data is not None,
            "error": self._error,
        }

    def job(self, job_id: str) -> EngineJob | None:
        return self._jobs.get(job_id)

    async def run_refresh(self, job: EngineJob) -> None:
        try:
            self.refresh()
            job.status = "completed"
        except Exception as exc:
            job.status = "failed"
            job.error = str(exc)

    def submit_refresh(self) -> str:
        job_id = str(uuid.uuid4())
        job = EngineJob(job_id)
        self._jobs[job_id] = job
        asyncio.create_task(self.run_refresh(job))
        return job_id
