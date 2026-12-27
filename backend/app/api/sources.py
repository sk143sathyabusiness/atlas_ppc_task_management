import os
from dataclasses import replace
from datetime import datetime, timezone
from typing import Callable

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel
from starlette.concurrency import run_in_threadpool

from app.services.remote import (
    RemoteFetcher,
    RemoteFile,
    RemoteFileTooLarge,
    extract_drive_file_id,
    extract_onedrive_share_url,
)
from app.api.deps import UserStore
from app.api.upload import accept_snapshot
from app.services.store import ALLOWED_EXTENSIONS, ALL_ROLES, Role, SourceKind, SourceSnapshot, SourceStatus, SourceStore

router = APIRouter()

LinkValidator = Callable[[str], str | None]

_VALIDATORS: dict[str, LinkValidator] = {
    "drive": extract_drive_file_id,
    "onedrive": extract_onedrive_share_url,
}


class SourceLink(BaseModel):
    role: Role
    link: str


def _find_file(role: Role, files: list[RemoteFile]) -> RemoteFile | None:
    matches = [f for f in files if os.path.splitext(f.name)[1].lower() in ALLOWED_EXTENSIONS[role]]
    if role == 'history' and len(matches) != 1:
        raise HTTPException(422, 'Select one .xlsx history workbook')
    return next(iter(matches), None)


def _record_error(store: SourceStore, role: Role, source_kind: SourceKind, link: str, exc: Exception) -> None:
    snapshot = store.get(role)
    if snapshot is None:
        store.set_snapshot(
            SourceSnapshot(
                role=role,
                source_kind=source_kind,
                location=link,
                last_synced=None,
                data=None,
                last_error=str(exc),
            )
        )
        return
    store.set_snapshot(replace(snapshot, last_error=str(exc)))


async def _sync_source(
    store: SourceStore,
    role: Role,
    link: str,
    source_kind: SourceKind,
    fetcher: RemoteFetcher,
    max_bytes: int,
) -> SourceStatus:
    validator = _VALIDATORS[source_kind]
    if validator(link) is None:
        raise HTTPException(status_code=422, detail=f"{link}: unsupported link")
    try:
        files = await fetcher.fetch(link)
    except Exception as exc:
        if role == 'history' and isinstance(exc, RemoteFileTooLarge):
            raise HTTPException(413, str(exc)) from exc
        if role != 'history':
            _record_error(store, role, source_kind, link, exc)
        elif store.get(role) is not None:
            _record_error(store, role, source_kind, link, exc)
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    found = _find_file(role, files)
    if found is None:
        error = ValueError(f"{link}: no supported file found for role {role}")
        _record_error(store, role, source_kind, link, error)
        raise HTTPException(502, str(error))
    snapshot = SourceSnapshot(
        role=role,
        source_kind=source_kind,
        location=link,
        last_synced=datetime.now(timezone.utc),
        data=found.data,
        last_error=None,
    )
    await run_in_threadpool(accept_snapshot, store, snapshot, max_bytes)
    return store.role_status(role)


@router.post("/api/sources/drive")
async def connect_drive(request: Request, body: SourceLink, store: UserStore) -> SourceStatus:
    state = request.app.state
    return await _sync_source(store, body.role, body.link, "drive", state.drive_fetcher, state.settings.max_upload_bytes)


@router.post("/api/sources/onedrive")
async def connect_onedrive(request: Request, body: SourceLink, store: UserStore) -> SourceStatus:
    state = request.app.state
    return await _sync_source(store, body.role, body.link, "onedrive", state.onedrive_fetcher, state.settings.max_upload_bytes)


@router.post("/api/sources/refresh")
async def refresh_sources(request: Request, store: UserStore) -> dict[Role, SourceStatus]:
    for role in (*ALL_ROLES, 'history'):
        snapshot = store.get(role)
        if snapshot is None or snapshot.data is None:
            continue
        if snapshot.source_kind == "upload":
            continue
        fetcher = (
            request.app.state.drive_fetcher
            if snapshot.source_kind == "drive"
            else request.app.state.onedrive_fetcher
        )
        try:
            await _sync_source(store, role, snapshot.location, snapshot.source_kind, fetcher, request.app.state.settings.max_upload_bytes)
        except HTTPException:
            continue
    result = {role: store.role_status(role) for role in ALL_ROLES}
    history = store.role_status('history')
    if history.has_document:
        result['history'] = history
    return result
