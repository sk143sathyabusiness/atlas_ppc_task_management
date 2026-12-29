from __future__ import annotations

from dataclasses import dataclass, replace
from datetime import datetime
from fastapi import HTTPException
from threading import Lock, RLock
from typing import TYPE_CHECKING, Literal

from pydantic import BaseModel

from app.services.alert_history import build_workbook, load_history

if TYPE_CHECKING:
    from app.services.engine_service import TrimsEngineService
    from app.services.persistence import SnapshotRepository

SourceKind = Literal["upload", "drive", "onedrive"]

Role = Literal["meeting", "bom", "master", "plan", "history"]

ALL_ROLES: tuple[Role, ...] = ("meeting", "bom", "master", "plan")

ALLOWED_EXTENSIONS: dict[Role, tuple[str, ...]] = {
    "meeting": (".xlsx",),
    "bom": (".xlsb",),
    "master": (".xlsb",),
    "plan": (".xlsb",),
    "history": (".xlsx",),
}


@dataclass
class SourceSnapshot:
    role: Role
    source_kind: SourceKind
    location: str
    last_synced: datetime | None
    data: bytes | None
    last_error: str | None


class SourceStatus(BaseModel):
    role: Role
    source_kind: SourceKind | None
    location: str | None
    last_synced: datetime | None
    has_document: bool
    last_error: str | None


@dataclass(frozen=True)
class HistoryState:
    rows: list[dict[str, str]]
    overrides: dict[str, str]


class SessionRegistry:
    def __init__(self, repository: SnapshotRepository | None = None) -> None:
        self.repository = repository
        self.lock = Lock()
        self.stores: dict[str, SourceStore] = {}
        self.engines: dict[str, TrimsEngineService] = {}


class SourceStore:
    sessions = SessionRegistry()

    @classmethod
    def configure(cls, repository: SnapshotRepository) -> SessionRegistry:
        sessions = SessionRegistry(repository)
        cls.sessions = sessions
        return sessions

    @classmethod
    def for_user(cls, user_id: str, sessions: SessionRegistry | None = None) -> SourceStore:
        sessions = sessions or cls.sessions
        with sessions.lock:
            if user_id not in sessions.stores:
                sessions.stores[user_id] = cls(user_id, sessions.repository)
            return sessions.stores[user_id]

    def __init__(self, user_id: str, repository: SnapshotRepository | None = None) -> None:
        self._user_id = user_id
        self._repository = repository
        try:
            snapshots = repository.load_all(user_id) if repository is not None else []
        except Exception as exc:
            print(f"Warning: could not load snapshots from repository: {exc}")
            snapshots = []
        self._snapshots = {s.role: s for s in snapshots if s.role in ALL_ROLES}
        self.lock = RLock()
        self.history = HistoryState([], {})

    def set_snapshot(self, snapshot: SourceSnapshot, max_bytes: int | None = None) -> HistoryState | None:
        if snapshot.role == 'history':
            if not snapshot.data:
                raise HTTPException(status_code=422, detail='Empty history workbook')
            try:
                state = HistoryState(*load_history(snapshot.data, max_bytes))
            except ValueError as exc:
                if "exceeds" in str(exc).lower():
                    raise HTTPException(status_code=413, detail=str(exc)) from exc
                raise HTTPException(status_code=422, detail=f"Could not read history workbook: {exc}") from exc
            with self.lock:
                self.history = state
                self._snapshots['history'] = snapshot
            return state
        with self.lock:
            previous = self._snapshots.get(snapshot.role)
            self._snapshots[snapshot.role] = snapshot
        if self._repository is not None:
            try:
                self._repository.save(self._user_id, snapshot)
            except Exception as exc:
                with self.lock:
                    if previous is None:
                        self._snapshots.pop(snapshot.role, None)
                    else:
                        self._snapshots[snapshot.role] = previous
                print(f"Warning: could not save snapshot to repository: {exc}")
                raise HTTPException(
                    status_code=503,
                    detail="Could not save the uploaded source. Please try again.",
                ) from exc
        return None

    def history_state(self) -> dict:
        with self.lock:
            return {
                "rows": [dict(row) for row in self.history.rows],
                "overrides": dict(self.history.overrides),
            }

    def update_history(self, rows: list[dict[str, str]], overrides: dict[str, str]) -> None:
        """Persist merged alert history in memory without touching the repository."""
        with self.lock:
            self.history = HistoryState([dict(row) for row in rows], dict(overrides))
            snapshot = self._snapshots.get('history')
            if snapshot is not None:
                self._snapshots['history'] = replace(
                    snapshot, data=build_workbook(rows, overrides)
                )

    def get(self, role: Role) -> SourceSnapshot | None:
        return self._snapshots.get(role)

    def role_status(self, role: Role) -> SourceStatus:
        snapshot = self._snapshots.get(role)
        if snapshot is None:
            return SourceStatus(
                role=role,
                source_kind=None,
                location=None,
                last_synced=None,
                has_document=False,
                last_error=None,
            )
        return SourceStatus(
            role=role,
            source_kind=snapshot.source_kind,
            location=snapshot.location,
            last_synced=snapshot.last_synced,
            has_document=snapshot.data is not None,
            last_error=snapshot.last_error,
        )

    def statuses(self) -> dict[Role, SourceStatus]:
        result = {role: self.role_status(role) for role in ALL_ROLES}
        history = self.role_status('history')
        if history.has_document:
            result['history'] = history
        return result

    def version(self) -> int:
        return len(self._snapshots)

    def clear(self) -> None:
        with self.lock:
            self._snapshots.clear()
            self.history = HistoryState([], {})
