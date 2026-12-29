import os
from datetime import datetime, timezone

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from app.core.config import get_settings
from app.api.deps import UserStore
from app.services.store import ALLOWED_EXTENSIONS, Role, SourceSnapshot, SourceStatus

router = APIRouter()

_CHUNK_SIZE = 1024 * 1024


@router.get("/api/sources/status")
def sources_status(store: UserStore) -> dict[Role, SourceStatus]:
    return store.statuses()


@router.post("/api/upload")
def upload_source(store: UserStore, role: Role = Form(...), file: UploadFile = File(...)) -> SourceStatus:
    settings = get_settings()
    filename = file.filename or ""
    suffix = os.path.splitext(filename)[1].lower()
    if suffix not in ALLOWED_EXTENSIONS[role]:
        raise HTTPException(
            status_code=422,
            detail=f"{filename}: role {role} allows {', '.join(ALLOWED_EXTENSIONS[role])}",
        )
    buffer = bytearray()
    while chunk := file.file.read(_CHUNK_SIZE):
        buffer.extend(chunk)
        if len(buffer) > settings.max_upload_bytes:
            raise HTTPException(
                status_code=413,
                detail=f"{filename}: file exceeds {settings.max_upload_bytes} bytes",
            )
    store.set_snapshot(
        SourceSnapshot(
            role=role,
            source_kind="upload",
            location=filename,
            last_synced=datetime.now(timezone.utc),
            data=bytes(buffer),
            last_error=None,
        ),
        settings.max_upload_bytes,
    )
    return store.role_status(role)


def accept_snapshot(store: SourceStore, snapshot: SourceSnapshot, max_bytes: int) -> None:
    """Store an uploaded source snapshot. Parsing/validation happens elsewhere."""
    store.set_snapshot(snapshot, max_bytes)
