import base64
import hashlib
import uuid
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Protocol

import httpx

from app.core.config import Settings
from app.services.store import SourceSnapshot

_SNAPSHOT_TIMEOUT = httpx.Timeout(connect=10.0, read=45.0, write=45.0, pool=10.0)
_REQUEST_ATTEMPTS = 2
_SNAPSHOT_TABLE = "/rest/v1/atlas_source_snapshots"
_SNAPSHOT_BUCKET = "atlas-source-snapshots"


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


class SupabaseRequestError(RuntimeError):
    pass


class SupabaseRepository:
    """Persist snapshot metadata in Postgres and binaries in private Storage."""

    def __init__(self, base_url: str, service_key: str, http: httpx.Client) -> None:
        self._base_url = base_url.rstrip("/")
        self._service_key = service_key
        self._http = http

    def _headers(self) -> dict[str, str]:
        return {
            "apikey": self._service_key,
            "Authorization": f"Bearer {self._service_key}",
        }

    @staticmethod
    def _is_not_found(response: httpx.Response) -> bool:
        if response.status_code == 404:
            return True
        if response.status_code != 400:
            return False
        try:
            payload = response.json()
        except ValueError:
            return "not found" in response.text.lower()
        return str(payload.get("statusCode", "")) == "404" or str(payload.get("code", "")).lower() == "nosuchkey"

    def _request(
        self,
        method: str,
        url: str,
        *,
        allow_not_found: bool = False,
        **kwargs: Any,
    ) -> httpx.Response:
        """Send an idempotent Supabase request, retrying one transient failure."""
        for attempt in range(_REQUEST_ATTEMPTS):
            try:
                response = self._http.request(method, url, **kwargs)
                if response.status_code >= 500 and attempt + 1 < _REQUEST_ATTEMPTS:
                    continue
                if allow_not_found and self._is_not_found(response):
                    return response
                if response.status_code >= 400:
                    detail = response.text[:500].strip()
                    raise SupabaseRequestError(
                        f"Supabase {method} {url} returned {response.status_code}: {detail}"
                    )
                return response
            except (httpx.TimeoutException, httpx.TransportError):
                if attempt + 1 >= _REQUEST_ATTEMPTS:
                    raise
        raise SupabaseRequestError("Supabase request failed without a response")

    @staticmethod
    def _object_url(storage_path: str) -> str:
        return f"/storage/v1/object/{_SNAPSHOT_BUCKET}/{storage_path}"

    @staticmethod
    def _new_object_path(user_id: str, role: str) -> str:
        user_hash = hashlib.sha256(user_id.encode("utf-8")).hexdigest()[:32]
        return f"{user_hash}/{role}/{uuid.uuid4().hex}.bin"

    def _upload_object(self, storage_path: str, data: bytes) -> None:
        self._request(
            "POST",
            f"{self._base_url}{self._object_url(storage_path)}",
            content=data,
            headers={
                **self._headers(),
                "Content-Type": "application/octet-stream",
                "x-upsert": "true",
                "cache-control": "3600",
            },
        )

    def _download_object(self, storage_path: str) -> bytes:
        response = self._request(
            "GET",
            f"{self._base_url}{self._object_url(storage_path)}",
            headers=self._headers(),
            allow_not_found=True,
        )
        if self._is_not_found(response):
            raise FileNotFoundError(f"Snapshot object not found: {storage_path}")
        return response.content

    def _delete_object(self, storage_path: str) -> None:
        response = self._request(
            "DELETE",
            f"{self._base_url}{self._object_url(storage_path)}",
            headers=self._headers(),
            allow_not_found=True,
        )
        if self._is_not_found(response):
            return

    def _existing_storage_path(self, user_id: str, role: str) -> str | None:
        response = self._request(
            "GET",
            f"{self._base_url}{_SNAPSHOT_TABLE}",
            params={
                "select": "storage_path",
                "user_id": f"eq.{user_id}",
                "role": f"eq.{role}",
                "limit": "1",
            },
            headers=self._headers(),
        )
        rows = response.json()
        if isinstance(rows, list) and rows:
            path = rows[0].get("storage_path")
            return str(path) if path else None
        return None

    def _upsert_metadata(self, payload: dict[str, Any]) -> None:
        self._request(
            "POST",
            f"{self._base_url}{_SNAPSHOT_TABLE}",
            params={"on_conflict": "user_id,role"},
            json=payload,
            headers={**self._headers(), "Prefer": "resolution=merge-duplicates"},
        )

    def save(self, user_id: str, snapshot: SourceSnapshot) -> None:
        metadata: dict[str, Any] = {
            "user_id": user_id,
            "role": snapshot.role,
            "source_kind": snapshot.source_kind,
            "location": snapshot.location,
            "last_synced": snapshot.last_synced.isoformat() if snapshot.last_synced else None,
            "last_error": snapshot.last_error,
            "data": None,
            "storage_path": None,
        }
        if snapshot.data is None:
            self._upsert_metadata(metadata)
            return

        old_path: str | None = None
        try:
            old_path = self._existing_storage_path(user_id, snapshot.role)
        except Exception as exc:
            print(f"Warning: could not read previous storage path: {exc}")

        storage_path = self._new_object_path(user_id, snapshot.role)
        uploaded = False
        try:
            self._upload_object(storage_path, snapshot.data)
            uploaded = True
            metadata["storage_path"] = storage_path
            self._upsert_metadata(metadata)
        except Exception:
            if uploaded:
                try:
                    self._delete_object(storage_path)
                except Exception as cleanup_exc:
                    print(f"Warning: could not remove orphaned snapshot object: {cleanup_exc}")
            raise

        if old_path and old_path != storage_path:
            try:
                self._delete_object(old_path)
            except Exception as cleanup_exc:
                print(f"Warning: could not remove previous snapshot object: {cleanup_exc}")

    def load_all(self, user_id: str) -> list[SourceSnapshot]:
        response = self._request(
            "GET",
            f"{self._base_url}{_SNAPSHOT_TABLE}",
            params={"select": "*", "user_id": f"eq.{user_id}"},
            headers=self._headers(),
        )
        rows = [row for row in response.json() if row.get("user_id") == user_id]

        def load_row(row: dict[str, Any]) -> SourceSnapshot:
            storage_path = row.get("storage_path")
            if storage_path:
                try:
                    data = self._download_object(str(storage_path))
                except Exception as exc:
                    print(f"Warning: could not load snapshot object {storage_path}: {exc}")
                    data = None
            else:
                encoded = row.get("data")
                data = base64.b64decode(encoded) if encoded else None
            return self._to_snapshot(row, data)

        if len(rows) > 1 and any(row.get("storage_path") for row in rows):
            with ThreadPoolExecutor(max_workers=min(4, len(rows))) as pool:
                return list(pool.map(load_row, rows))
        return [load_row(row) for row in rows]

    def _to_snapshot(self, row: dict[str, Any], data: bytes | None) -> SourceSnapshot:
        last_synced = row.get("last_synced")
        return SourceSnapshot(
            role=row["role"],
            source_kind=row["source_kind"],
            location=row["location"],
            last_synced=datetime.fromisoformat(last_synced) if last_synced else None,
            data=data,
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
