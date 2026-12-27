import shutil
import tempfile
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException, Request
from starlette.background import BackgroundTask
from starlette.responses import FileResponse

from app.engine.refresh import save, view
from app.engine.trims import articles
from app.engine.tracker import enrich
from app.services import alert_history
from app.api.deps import UserEngine, UserStore

router = APIRouter()


@router.post("/api/trims/refresh")
async def refresh_trims(engine_service: UserEngine) -> dict[str, str]:
    return {"job_id": engine_service.submit_refresh()}


@router.get("/api/trims/status")
def trims_status(engine_service: UserEngine) -> dict[str, Any]:
    return engine_service.status()


@router.get("/api/trims/summary")
def trims_summary(engine_service: UserEngine, week: int = 0) -> dict[str, Any]:
    data = engine_service.get_data()
    if data is None:
        raise HTTPException(status_code=404, detail="no data")
    for entry in data.get("summary") or []:
        if entry.get("week") == week:
            return entry
    raise HTTPException(status_code=404, detail=f"no summary for week {week}")


@router.get("/api/trims/rows")
def trims_rows(engine_service: UserEngine, week: int = 0, mode: str = "departments", location: str | None = None) -> dict[str, Any]:
    data = engine_service.get_data()
    if data is None:
        raise HTTPException(status_code=404, detail="no data")
    rows = list(view(data, mode, week=week, location=location))
    return {"mode": mode, "week": week, "location": location, "rows": rows}


@router.get("/api/trims/detail/{row_id}")
def trims_detail(engine_service: UserEngine, row_id: str, sheet: str | None = None, source_row: int | None = None) -> dict[str, Any]:
    data = engine_service.get_data()
    if data is None:
        raise HTTPException(status_code=404, detail="no data")
    for row in data.get("rows") or []:
        if str(row.get("id")) != row_id:
            continue
        if sheet is not None and row.get("sheet") != sheet:
            continue
        if source_row is not None and row.get("source_row") != source_row:
            continue
        return row
    raise HTTPException(status_code=404, detail=f"row {row_id} not found")


@router.get("/api/trims/export")
def trims_export(engine_service: UserEngine) -> FileResponse:
    data = engine_service.get_data()
    if data is None:
        raise HTTPException(status_code=404, detail="no data")
    tmp_dir = tempfile.mkdtemp()
    path = Path(tmp_dir) / "result.zip"
    save(data, path)

    def cleanup() -> None:
        shutil.rmtree(tmp_dir, ignore_errors=True)

    return FileResponse(
        path,
        media_type="application/zip",
        filename="trims_result.zip",
        background=BackgroundTask(cleanup),
    )


@router.get("/api/trims/articles")
def trims_articles(request: Request, engine_service: UserEngine, store: UserStore) -> dict[str, Any]:
    snapshot = engine_service.get_snapshot()
    if snapshot is None:
        return {"articles": [], "as_of": None, "version": None}
    status = engine_service.status()
    user = request.headers.get("X-Atlas-User","").strip()
    receipts = []
    reg = getattr(request.app.state, "receipt_registry", None)
    if reg is not None and user:
        receipts = reg.for_user(user).list()
    by_article = {}
    for rec in receipts:
        by_article.setdefault(rec["article_id"], []).append(rec)
    hist = store.get("history")
    _rows, overrides = alert_history.load_history(hist.data if hist else None)
    return {
        "articles": enrich(articles(snapshot, by_article), status["as_of"], overrides),
        "as_of": status["as_of"],
        "version": status["version"],
    }
