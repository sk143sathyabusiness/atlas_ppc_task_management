import base64
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Protocol

import httpx

from app.core.config import Settings
from app.services.store import SourceSnapshot

_SNAPSHOT_TIMEOUT = httpx.Timeout(connect=10.0, read=45.0, write=45.0, pool=10.0)
_REQUEST_ATTEMPTS = 2


class SnapshotRepository(Protocol):
    def save(self, user_id: str, snapshot: SourceSnapshot) -> None: ...

    def load_all(self, user_id: str) -> list[SourceSnapshot]: ...


class InMemoryRepository:
    def __init__(self) -> None:
        self._snapshots: dict[str, dict[str, SourceSnapshot]] = {}

    def save(self, user_id: str, snapshot: SourceSnapshot) -> None:
        self._snapshots.setdefault(user_id, {})[snapshot.role] = snapshot

    def load_all(self, user_id: str) -> list[SourceSnapshot]:
        return list(self._snapshots.get(user_id, {}).values())


class SupabaseRepository:
    def __init__(self, base_url: str, service_key: str, http: httpx.Client) -> None:
        self._base_url = base_url.rstrip("/")
        self._service_key = service_key
        self._http = http

    def _headers(self) -> dict[str, str]:
        return {
            "apikey": self._service_key,
            "Authorization": f"Bearer {self._service_key}",
        }

    def _request(self, method: str, url: str, **kwargs: Any) -> httpx.Response:
        """Send an idempotent Supabase REST request, retrying one transient failure."""
        for attempt in range(_REQUEST_ATTEMPTS):
            try:
                response = self._http.request(method, url, **kwargs)
                if response.status_code >= 500 and attempt + 1 < _REQUEST_ATTEMPTS:
                    continue
                response.raise_for_status()
                return response
            except (httpx.TimeoutException, httpx.TransportError):
                if attempt + 1 >= _REQUEST_ATTEMPTS:
                    raise
        raise RuntimeError("Supabase request failed without a response")

    def save(self, user_id: str, snapshot: SourceSnapshot) -> None:
        payload = {
            "user_id": user_id,
            "role": snapshot.role,
            "source_kind": snapshot.source_kind,
            "location": snapshot.location,
            "last_synced": snapshot.last_synced.isoformat() if snapshot.last_synced else None,
            "last_error": snapshot.last_error,
            "data": base64.b64encode(snapshot.data).decode("ascii") if snapshot.data else None,
        }
        self._request(
            "POST",
            f"{self._base_url}/rest/v1/atlas_source_snapshots",
            params={"on_conflict": "user_id,role"},
            json=payload,
            headers={**self._headers(), "Prefer": "resolution=merge-duplicates"},
        )

    def load_all(self, user_id: str) -> list[SourceSnapshot]:
        response = self._request(
            "GET",
            f"{self._base_url}/rest/v1/atlas_source_snapshots",
            params={"select": "*", "user_id": f"eq.{user_id}"},
            headers=self._headers(),
        )
        return [self._to_snapshot(row) for row in response.json() if row.get("user_id") == user_id]

    def _to_snapshot(self, row: dict[str, Any]) -> SourceSnapshot:
        data = row.get("data")
        last_synced = row.get("last_synced")
        return SourceSnapshot(
            role=row["role"],
            source_kind=row["source_kind"],
            location=row["location"],
            last_synced=datetime.fromisoformat(last_synced) if last_synced else None,
            data=base64.b64decode(data) if data else None,
            last_error=row.get("last_error"),
        )


def build_repository(settings: Settings) -> SnapshotRepository:
    if settings.supabase_url and settings.supabase_key:
        return SupabaseRepository(
            base_url=settings.supabase_url,
            service_key=settings.supabase_key,
            http=httpx.Client(timeout=_SNAPSHOT_TIMEOUT),
        )
    return InMemoryRepository()
