from __future__ import annotations

import datetime as dt
from typing import Any
from urllib.parse import quote

from fastapi import APIRouter, File, HTTPException, Request, UploadFile
from starlette.responses import Response

from app.api.deps import UserEngine, UserStore
from app.engine.tracker import enrich, po_rollup, trim_stage_map
from app.engine.trims import articles
from app.services import alert_history
from app.services.store import SourceSnapshot

router = APIRouter()

IST = dt.timezone(dt.timedelta(hours=5, minutes=30))


def _states(request: Request) -> dict[str, dict[str, Any]]:
    states = getattr(request.app.state, "tracker_states", None)
    if states is None:
        states = {}
        request.app.state.tracker_states = states
    return states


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
    states = _states(request)
    state = states.get(user)
    if state is None:
        snapshot = store.get("history")
        rows, overrides = alert_history.load_history(snapshot.data if snapshot else None)
        state = {"rows": rows, "overrides": overrides}
        states[user] = state
    return state


def _today(as_of: str | None) -> str:
    return as_of or dt.datetime.now(IST).date().isoformat()


@router.get("/api/trims/po-tracker")
def po_tracker(request: Request, engine_service: UserEngine, store: UserStore) -> dict[str, Any]:
    user = request.headers.get("X-Atlas-User", "").strip()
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
def tracker_sync(request: Request, engine_service: UserEngine, store: UserStore) -> dict[str, Any]:
    user = request.headers.get("X-Atlas-User", "").strip()
    rows, as_of = _current_articles(request, engine_service, user)
    state = _state_for(request, store, user)
    enriched = enrich(rows, as_of, state["overrides"])
    today = _today(as_of)
    merged, current = alert_history.merge(state["rows"], alert_history.current_alerts(enriched), today)
    state["rows"] = merged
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
def tracker_history(request: Request, store: UserStore) -> dict[str, Any]:
    user = request.headers.get("X-Atlas-User", "").strip()
    state = _state_for(request, store, user)
    return {"history": state["rows"], "overrides": state["overrides"]}


@router.get("/api/trims/tracker/history.xlsx")
def tracker_history_download(request: Request, engine_service: UserEngine, store: UserStore) -> Response:
    user = request.headers.get("X-Atlas-User", "").strip()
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
    user = request.headers.get("X-Atlas-User", "").strip()
    data = await file.read()
    try:
        rows, overrides = alert_history.load_history(data)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Could not read history workbook: {exc}") from exc
    states = _states(request)
    states[user] = {"rows": rows, "overrides": overrides}
    store.set_snapshot(
        SourceSnapshot(
            role="history",
            source_kind="upload",
            location=file.filename or "ppc_po_alert_history.xlsx",
            last_synced=dt.datetime.now(dt.timezone.utc),
            data=data,
            last_error=None,
        )
    )
    return {"rows": len(rows), "overrides": len(overrides)}
