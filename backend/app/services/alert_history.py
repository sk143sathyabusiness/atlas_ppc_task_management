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


def _text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, (dt.datetime, dt.date)):
        return value.date().isoformat() if isinstance(value, dt.datetime) else value.isoformat()
    return str(value).strip()


def load_history(data: bytes | None) -> tuple[list[dict[str, str]], dict[str, str]]:
    """Read history rows and trim-stage overrides from the connector workbook."""
    if not data:
        return [], {}
    wb = load_workbook(BytesIO(data), read_only=True, data_only=True)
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
        return rows, overrides
    finally:
        wb.close()


def build_workbook(rows: list[dict[str, str]], trim_stages: dict[str, str] | None = None) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = HISTORY_SHEET
    ws.append(HISTORY_COLUMNS)
    for r in rows:
        ws.append([
            r.get("id", ""), r.get("key", ""), r.get("po", ""), r.get("buyer", ""),
            r.get("article", ""), r.get("alert", ""), r.get("label", ""), r.get("severity", ""),
            r.get("state", ""), r.get("first_seen", ""), r.get("last_checked", ""),
            r.get("ack_by", ""), r.get("ack_at", ""), r.get("resolved_at", ""), r.get("detail", ""),
        ])
    ws2 = wb.create_sheet(STAGE_SHEET)
    ws2.append(STAGE_COLUMNS)
    for group, stage in sorted((trim_stages or {}).items()):
        ws2.append([group, stage])
    out = BytesIO()
    wb.save(out)
    return out.getvalue()


def current_alerts(articles: list[dict[str, Any]]) -> list[dict[str, str]]:
    """Flatten tracker alerts from enriched article rows."""
    out: list[dict[str, str]] = []
    for a in articles:
        tr = a.get("tracker") or {}
        for al in tr.get("alerts") or []:
            out.append({
                "key": f"{a.get('id')}|{al['key']}",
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


def merge(
    history: list[dict[str, str]],
    alerts: list[dict[str, str]],
    today: str,
) -> tuple[list[dict[str, str]], list[dict[str, str]]]:
    """Update open alerts, close cleared ones, open new rows. Old rows are kept."""
    by_key: dict[str, dict[str, str]] = {}
    for rec in alerts:
        by_key.setdefault(rec["key"], rec)
    seen: set[str] = set()
    out: list[dict[str, str]] = []
    for row in history:
        row = dict(row)
        if row.get("state") == "resolved":
            out.append(row)
            continue
        rec = by_key.get(row.get("key", ""))
        if rec:
            seen.add(rec["key"])
            row.update({
                "last_checked": today,
                "severity": rec["severity"],
                "label": rec["label"],
                "detail": rec["detail"],
                "state": "open",
            })
            if not row.get("first_seen"):
                row["first_seen"] = today
        else:
            row["state"] = "resolved"
            row["resolved_at"] = today
        out.append(row)
    for rec in alerts:
        if rec["key"] in seen:
            continue
        out.append({
            "id": uuid.uuid4().hex,
            "key": rec["key"],
            "po": rec["po"],
            "buyer": rec["buyer"],
            "article": rec["article"],
            "alert": rec["alert"],
            "label": rec["label"],
            "severity": rec["severity"],
            "state": "open",
            "first_seen": today,
            "last_checked": today,
            "ack_by": "",
            "ack_at": "",
            "resolved_at": "",
            "detail": rec["detail"],
        })
    return out, alerts
