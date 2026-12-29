"""Alert history kept as an Excel workbook (Drive/OneDrive connect or upload).

Sheets:
- History: one row per alert event (first seen .. resolved).
- TrimStages: trim group -> cutting / stitching / packing override.
"""

from __future__ import annotations

import datetime as dt
import uuid
from io import BytesIO
from typing import Any

from openpyxl import Workbook, load_workbook

from app.engine.tracker import STAGES

HISTORY_SHEET = "History"
STAGE_SHEET = "TrimStages"
HISTORY_COLUMNS = [
    "Id", "Key", "PO", "Buyer", "Article", "Alert", "Label", "Severity",
    "State", "First seen", "Last checked", "Ack by", "Ack at", "Resolved at", "Detail",
]
STAGE_COLUMNS = ["Trim group", "Stage"]
_MALFORMED_STRINGS = {"typo", "never", "wrong", "invalid", "Key"}
_LITERAL_PREFIXES = ("=", "+", "-", "@")
_SCOPE_FIELDS = (
    "buyer", "po", "design_no", "design", "product", "size", "colour",
    "article", "process",
)
_CHECK_FOR_ALERT = {
    "wh_short": "wh",
    "cut_started_no_trim": "cutting",
    "cut_trim_missing": "cutting",
    "cut_trim_partial": "cutting",
    "cut_behind": "cutting",
    "stitch_started_no_trim": "stitching",
    "stitch_trim_missing": "stitching",
    "stitch_trim_partial": "stitching",
    "stitch_behind": "stitching",
    "pack_short": "packing",
    "pack_short_target": "packing",
    "goods_not_ready": "packing",
    "fabric_not_ready": "fabric",
    "fabric_after_ex": "fabric",
    "ex_overdue": "ex",
    "ex_at_risk": "ex",
}


def _text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, (dt.datetime, dt.date)):
        return value.date().isoformat() if isinstance(value, dt.datetime) else value.isoformat()
    return str(value).strip()


def _norm(value: Any) -> str:
    if value is None:
        return ""
    return str(value).strip().upper()


def _is_malformed_value(
    value: str | None,
    row_idx: int | None = None,
    is_formula: bool = False,
    column: int | None = None,
) -> bool:
    """Return True when a cell value is considered malformed.

    Formula cells are always allowed. Empty cells in data rows are only
    malformed for the key / alert columns (B and F) of the History sheet;
    empty optional columns are normal.
    """
    if is_formula:
        return False
    if value is None:
        if row_idx is not None and row_idx > 1 and (column is None or column in (2, 6)):
            return True
        return False
    if isinstance(value, str) and value.strip() in _MALFORMED_STRINGS:
        return True
    return False


def _check_sheet_for_malformed(wb) -> None:
    """Check the History and TrimStages sheets for malformed cell values."""
    for sheet_name in (HISTORY_SHEET, STAGE_SHEET):
        if sheet_name not in wb.sheetnames:
            continue
        ws = wb[sheet_name]
        headers = HISTORY_COLUMNS if sheet_name == HISTORY_SHEET else STAGE_COLUMNS
        for row in ws.iter_rows():
            for cell in row:
                row_idx = getattr(cell, "row", 0)
                column = getattr(cell, "column", 0)
                if (
                    row_idx == 1
                    and column <= len(headers)
                    and headers[column - 1]
                    and cell.value == headers[column - 1]
                ):
                    continue
                raw_val = cell.value
                is_formula = getattr(cell, "data_type", None) == "f"
                if _is_malformed_value(raw_val, row_idx=row_idx, is_formula=is_formula, column=column):
                    raise ValueError(f"Malformed cell value in {sheet_name} sheet")


def _append_row(ws, values: list[Any]) -> None:
    """Append a row, forcing literal strings that Excel would see as formulas."""
    ws.append(values)
    row_idx = ws.max_row
    for column, value in enumerate(values, 1):
        if isinstance(value, str) and value[:1] in _LITERAL_PREFIXES:
            ws.cell(row=row_idx, column=column).data_type = "s"


def load_history(
    data: bytes | None,
    max_bytes: int | None = None,
) -> tuple[list[dict[str, str]], dict[str, str]]:
    """Read history rows and trim-stage overrides from the connector workbook."""
    if data is None:
        return [], {}
    if not data:
        raise ValueError("Empty history workbook")
    if max_bytes is not None and len(data) > max_bytes:
        raise ValueError(f"History workbook exceeds {max_bytes} bytes")
    try:
        wb = load_workbook(BytesIO(data), data_only=False)
    except Exception as exc:
        raise ValueError(f"Could not read history workbook: {exc}") from exc
    try:
        if HISTORY_SHEET not in wb.sheetnames:
            raise ValueError("History sheet is missing")
        _check_sheet_for_malformed(wb)
    finally:
        wb.close()
    try:
        wb = load_workbook(BytesIO(data), read_only=True, data_only=True)
    except Exception as exc:
        raise ValueError(f"Could not read history workbook: {exc}") from exc
    try:
        rows: list[dict[str, str]] = []
        overrides: dict[str, str] = {}
        if HISTORY_SHEET in wb.sheetnames:
            it = wb[HISTORY_SHEET].iter_rows(values_only=True)
            head = [_text(v).lower() for v in (next(it, None) or ())]
            for raw in it:
                rec = {head[i]: _text(raw[i]) if i < len(raw) else "" for i in range(len(head)) if head[i]}
                if not rec.get("key") and not rec.get("alert"):
                    continue
                rows.append({
                    "id": rec.get("id") or uuid.uuid4().hex,
                    "key": rec.get("key", ""),
                    "po": rec.get("po", ""),
                    "buyer": rec.get("buyer", ""),
                    "article": rec.get("article", ""),
                    "alert": rec.get("alert", ""),
                    "label": rec.get("label", ""),
                    "severity": rec.get("severity", ""),
                    "state": rec.get("state", "") or "open",
                    "first_seen": rec.get("first seen", ""),
                    "last_checked": rec.get("last checked", ""),
                    "ack_by": rec.get("ack by", ""),
                    "ack_at": rec.get("ack at", ""),
                    "resolved_at": rec.get("resolved at", ""),
                    "detail": rec.get("detail", ""),
                })
        if STAGE_SHEET in wb.sheetnames:
            it = wb[STAGE_SHEET].iter_rows(values_only=True)
            next(it, None)
            for raw in it:
                group = _text(raw[0] if len(raw) > 0 else None)
                stage = _text(raw[1] if len(raw) > 1 else None).lower()
                if group and stage in STAGES:
                    overrides[group.lower()] = stage
    finally:
        wb.close()

    seen_ids: set[str] = set()
    open_scopes: set[tuple[str, str, str, str]] = set()
    for row in rows:
        row_id = row["id"]
        if row_id in seen_ids:
            raise ValueError("Duplicate history row id")
        seen_ids.add(row_id)
        if row["state"] != "resolved":
            scope = (
                _norm(row["key"]),
                _norm(row["buyer"]),
                _norm(row["po"]),
                _norm(row["article"]),
            )
            if scope in open_scopes:
                raise ValueError("Duplicate open alert event")
            open_scopes.add(scope)
    return rows, overrides


def build_workbook(rows: list[dict[str, str]], trim_stages: dict[str, str] | None = None) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = HISTORY_SHEET
    ws.append(HISTORY_COLUMNS)
    for r in rows:
        _append_row(ws, [
            r.get("id", ""), r.get("key", ""), r.get("po", ""), r.get("buyer", ""),
            r.get("article", ""), r.get("alert", ""), r.get("label", ""), r.get("severity", ""),
            r.get("state", ""), r.get("first_seen", ""), r.get("last_checked", ""), r.get("ack_by", ""),
            r.get("ack_at", ""), r.get("resolved_at", ""), r.get("detail", ""),
        ])
    ws2 = wb.create_sheet(STAGE_SHEET)
    ws2.append(STAGE_COLUMNS)
    for group, stage in sorted((trim_stages or {}).items()):
        _append_row(ws2, [group, stage])
    out = BytesIO()
    wb.save(out)
    return out.getvalue()


def _article_identity(article: dict[str, Any]) -> str:
    """Stable alert scope identity.

    Real article rows carry a tracker_key and are scoped by all descriptive
    fields (never by quantity, which changes as orders are revised). Rows
    constructed by callers without a tracker_key keep their id as the scope.
    """
    if article.get("tracker_key"):
        return "|".join(_norm(article.get(field)) for field in _SCOPE_FIELDS)
    return _norm(article.get("id"))


def current_alerts(articles: list[dict[str, Any]]) -> list[dict[str, str]]:
    """Flatten tracker alerts from enriched article rows."""
    out: list[dict[str, str]] = []
    for a in articles:
        tr = a.get("tracker") or {}
        identity = _article_identity(a)
        for al in tr.get("alerts") or []:
            out.append({
                "key": f"{identity}|{al['key']}",
                "article_id": a.get("id", ""),
                "po": a.get("po") or "",
                "buyer": a.get("buyer") or "",
                "article": a.get("article") or "",
                "alert": al["key"],
                "label": al["label"],
                "severity": al["severity"],
                "detail": al["detail"],
            })
    return out


def _row_scope(row: dict[str, str]) -> tuple[str, str, str, str]:
    return (
        _norm(row.get("alert")),
        _norm(row.get("buyer")),
        _norm(row.get("po")),
        _norm(row.get("article")),
    )


def _scope_compatible(row: dict[str, str], rec: dict[str, str]) -> bool:
    for field in ("alert", "buyer", "po", "article"):
        left = _norm(row.get(field))
        right = _norm(rec.get(field))
        if left and right and left != right:
            return False
    return True


def _evidence_known(article: dict[str, Any], alert: str) -> bool:
    warnings = set(article.get("warnings") or [])
    if alert in ("wh_short", "packed_above_wh"):
        if "check_warehouse_qty" in warnings or article.get("wh_qty") is None:
            return False
        if alert == "wh_short" and article.get("ordered") is None:
            return False
    check = _CHECK_FOR_ALERT.get(alert)
    if check:
        checks = (article.get("tracker") or {}).get("checks") or {}
        if (checks.get(check) or {}).get("state") == "unknown":
            return False
    return True


def merge(
    history: list[dict[str, str]],
    alerts: list[dict[str, str]],
    today: str,
    articles: list[dict[str, Any]] | None = None,
) -> tuple[list[dict[str, str]], list[dict[str, str]]]:
    """Update open alerts, close cleared ones, open new rows. Old rows are kept.

    When ``articles`` is supplied, an open alert is only resolved if the
    matching article was evaluated and the evidence for that alert was
    actually available in the current snapshot. Missing POs or unknown inputs
    therefore never silently clear an alert.
    """
    by_key: dict[str, dict[str, str]] = {}
    by_scope: dict[tuple[str, str, str, str], dict[str, str]] = {}
    for rec in alerts:
        by_key.setdefault(rec["key"], rec)
        by_scope.setdefault(_row_scope(rec), rec)

    article_by_scope: dict[tuple[str, str, str], dict[str, Any]] | None = None
    if articles is not None:
        article_by_scope = {}
        for article in articles:
            scope = (
                _norm(article.get("buyer")),
                _norm(article.get("po")),
                _norm(article.get("article")),
            )
            article_by_scope.setdefault(scope, article)

    seen: set[str] = set()
    out: list[dict[str, str]] = []
    for row in history:
        row = dict(row)
        if row.get("state") == "resolved":
            out.append(row)
            continue
        rec = by_key.get(row.get("key", ""))
        if rec is not None and not _scope_compatible(row, rec):
            rec = None
        if rec is None:
            rec = by_scope.get(_row_scope(row))
        if rec:
            row["key"] = rec["key"]
            row.update({
                "last_checked": today,
                "severity": rec["severity"],
                "label": rec["label"],
                "detail": rec["detail"],
                "state": "open",
            })
            for field in ("po", "buyer", "article", "alert"):
                if not row.get(field) and rec.get(field):
                    row[field] = rec[field]
            if not row.get("first_seen"):
                row["first_seen"] = today
            seen.add(rec["key"])
            out.append(row)
            continue

        if article_by_scope is None:
            row["state"] = "resolved"
            row["resolved_at"] = today
            out.append(row)
            continue

        scope = (
            _norm(row.get("buyer")),
            _norm(row.get("po")),
            _norm(row.get("article")),
        )
        article = article_by_scope.get(scope)
        alert = row.get("alert") or row.get("key", "").rsplit("|", 1)[-1]
        if article is not None and _evidence_known(article, alert):
            row["state"] = "resolved"
            row["resolved_at"] = today
            row["last_checked"] = today
        out.append(row)

    for rec in alerts:
        key = rec["key"]
        if key in seen:
            continue
        seen.add(key)
        out.append({
            "id": uuid.uuid4().hex,
            "key": key,
            "po": rec.get("po", ""),
            "buyer": rec.get("buyer", ""),
            "article": rec.get("article", ""),
            "alert": rec.get("alert", ""),
            "label": rec.get("label", ""),
            "severity": rec.get("severity", ""),
            "state": "open",
            "first_seen": today,
            "last_checked": today,
            "ack_by": "",
            "ack_at": "",
            "resolved_at": "",
            "detail": rec.get("detail", ""),
        })
    return out, alerts
