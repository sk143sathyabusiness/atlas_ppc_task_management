from __future__ import annotations

import datetime as dt
from typing import Any
from urllib.parse import quote

from fastapi import APIRouter, File, HTTPException, Request, UploadFile
from starlette.responses import Response

from app.api.deps import CurrentUser, UserEngine, UserStore
from app.core.config import get_settings
from app.engine.tracker import enrich, po_rollup, trim_stage_map
from app.engine.trims import articles
from app.services import alert_history
from app.services.engine_service import TrimsEngineService, ist_today
from app.services.store import SourceSnapshot

router = APIRouter()

IST = dt.timezone(dt.timedelta(hours=5, minutes=30))
REQUIRED_ROLES = ("meeting", "bom", "master", "plan")


def _current_articles(request: Request, engine_service, user: str) -> tuple[list[dict[str, Any]], str | None]:
    snapshot = engine_service.get_snapshot()
    if snapshot is None:
        return [], None
    status = engine_service.status()
    receipts = []
    reg = getattr(request.app.state, "receipt_registry", None)
    if reg is not None and user:
        receipts = reg.for_user(user).list()
    by_article: dict[str, list] = {}
    for rec in receipts:
        by_article.setdefault(rec["article_id"], []).append(rec)
    return articles(snapshot, by_article), status.get("as_of")


def _state_for(request: Request, store, user: str) -> dict[str, Any]:
    # Always read from the store; no per-user cache can outlive a clear/replace.
    return store.history_state()


def _today(as_of: str | None) -> str:
    return as_of or dt.datetime.now(IST).date().isoformat()


def _ensure_syncable(engine_service: TrimsEngineService, store) -> None:
    status = engine_service.status()
    if status.get("error") or engine_service.get_snapshot() is None:
        raise HTTPException(409, "Tracker data is not ready; refresh the trims engine first")
    if status.get("as_of") != ist_today().isoformat():
        raise HTTPException(409, "Tracker data is stale; refresh the trims engine first")
    if status.get("version") is None or status.get("version") != engine_service.version():
        raise HTTPException(409, "Source files changed; refresh the trims engine first")
    for role in REQUIRED_ROLES:
        snapshot = store.get(role)
        if snapshot is None or snapshot.data is None or snapshot.last_error:
            raise HTTPException(409, "One or more source files are missing or failed to sync")


@router.get("/api/trims/po-tracker")
def po_tracker(request: Request, engine_service: UserEngine, store: UserStore, user: CurrentUser) -> dict[str, Any]:
    rows, as_of = _current_articles(request, engine_service, user)
    state = _state_for(request, store, user)
    enriched = enrich(rows, as_of, state["overrides"])
    return {
        "as_of": as_of,
        "articles": enriched,
        "pos": po_rollup(enriched),
        "trim_stages": trim_stage_map(rows, state["overrides"]),
    }


@router.post("/api/trims/tracker/sync")
def tracker_sync(request: Request, engine_service: UserEngine, store: UserStore, user: CurrentUser) -> dict[str, Any]:
    _ensure_syncable(engine_service, store)
    rows, as_of = _current_articles(request, engine_service, user)
    if not rows:
        raise HTTPException(409, "No tracker articles are available; refresh the trims engine first")
    state = _state_for(request, store, user)
    enriched = enrich(rows, as_of, state["overrides"])
    today = _today(as_of)
    merged, _current = alert_history.merge(
        state["rows"],
        alert_history.current_alerts(enriched),
        today,
        articles=enriched,
    )
    store.update_history(merged, state["overrides"])
    open_rows = [r for r in merged if r.get("state") != "resolved"]
    return {
        "as_of": as_of,
        "history": merged,
        "open": len(open_rows),
        "breach": sum(1 for r in open_rows if r.get("severity") == "breach"),
        "watch": sum(1 for r in open_rows if r.get("severity") == "watch"),
        "new": sum(1 for r in merged if r.get("first_seen") == today and r.get("state") != "resolved"),
        "trim_stages": trim_stage_map(rows, state["overrides"]),
        "pos": po_rollup(enriched),
    }


@router.get("/api/trims/tracker/history")
def tracker_history(request: Request, store: UserStore, user: CurrentUser) -> dict[str, Any]:
    state = _state_for(request, store, user)
    return {"history": state["rows"], "overrides": state["overrides"]}


@router.get("/api/trims/tracker/history.xlsx")
def tracker_history_download(request: Request, engine_service: UserEngine, store: UserStore, user: CurrentUser) -> Response:
    state = _state_for(request, store, user)
    rows, _as_of = _current_articles(request, engine_service, user)
    stages = trim_stage_map(rows, state["overrides"])
    data = alert_history.build_workbook(state["rows"], stages)
    return Response(
        content=data,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename*=UTF-8''{quote('ppc_po_alert_history.xlsx')}"},
    )


@router.post("/api/trims/tracker/history")
async def tracker_history_upload(
    request: Request,
    store: UserStore,
    file: UploadFile = File(...),
) -> dict[str, Any]:
    data = await file.read()
    settings = get_settings()
    if len(data) > settings.max_upload_bytes:
        raise HTTPException(413, f"History workbook exceeds {settings.max_upload_bytes} bytes")
    snapshot = SourceSnapshot(
        role="history",
        source_kind="upload",
        location=file.filename or "ppc_po_alert_history.xlsx",
        last_synced=dt.datetime.now(dt.timezone.utc),
        data=data,
        last_error=None,
    )
    state = store.set_snapshot(snapshot, settings.max_upload_bytes)
    return {"rows": len(state.rows), "overrides": len(state.overrides)}
