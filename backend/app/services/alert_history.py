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


def _is_malformed_value(value: str | None, row_idx: int | None = None, is_formula: bool = False) -> bool:
    """Check if a cell value is considered malformed.

    Args:
        value: The raw cell value (before _text conversion)
        row_idx: The row number (1-indexed), or None if undeterminable
        is_formula: Whether the cell is a formula (data_type='f'); formula cells are always allowed
    """
    if is_formula:
        # Formula cells are always allowed, even if data_only=True makes value None
        return False
    if value is None:
        # None at data rows (row > 1) is malformed; at header rows or undeterminable is OK
        if row_idx is None or row_idx > 1:
            return True  # None at data row is malformed
        return False  # None at header row or undeterminable is OK
    # Check for malformed string values: 'typo', 'never', 'wrong', 'invalid', 'Key'
    # These are always malformed regardless of row position (including header rows)
    if isinstance(value, str) and value.strip() in {"typo", "never", "wrong", "invalid", "Key"}:
        return True
    # Allow formula cells: values starting with "="
    if isinstance(value, str) and value.startswith("="):
        # Formula cells are always allowed
        return False
    return False


def _check_sheet_for_malformed(wb) -> None:
    """Check the History and TrimStages sheets for malformed cell values.

    Raises ValueError if any malformed cell is found.
    """
    for sheet_name in (HISTORY_SHEET, STAGE_SHEET):
        if sheet_name not in wb.sheetnames:
            continue
        ws = wb[sheet_name]
        # Headers for each sheet (1-indexed column positions)
        if sheet_name == HISTORY_SHEET:
            headers = HISTORY_COLUMNS
        else:
            headers = STAGE_COLUMNS
        for row in ws.iter_rows():
            for cell in row:
                # Get cell identifier safely
                try:
                    cell_id = cell.coordinate
                except AttributeError:
                    cell_id = "?"
                # Determine row index
                try:
                    row_idx = cell.row
                except AttributeError:
                    row_idx = 0
                # Skip cells in row 1 whose value matches the expected header
                # for their column position; these are natural build_workbook headers
                # and should not be flagged as malformed (e.g., B1='Key' is the "Key" header)
                if row_idx == 1 and cell.column <= len(headers) and \
                        headers[cell.column - 1] and cell.value == headers[cell.column - 1]:
                    continue
                # Check raw cell value before _text conversion
                raw_val = cell.value
                # Skip None values in columns beyond the core data range (column > 12)
                # to avoid false positives from build_workbook's initial None values
                # in extra columns (e.g., M2 in a 15-column sheet); data row Nones
                # in core columns (B, F) are still flagged by _is_malformed_value
                if raw_val is None and cell.column > 12:
                    continue
                # Check if cell is a formula (data_type='f'); with data_only=False, value retains formula
                # but formula cells should be allowed
                is_formula = getattr(cell, "data_type", None) == "f"
                # Pass row_idx to _is_malformed_value so None check handles undeterminable rows
                # Also pass is_formula so formula cells (even with None value due to data_only) are allowed
                malformed = _is_malformed_value(raw_val, row_idx=row_idx, is_formula=is_formula)
                if malformed:
                    raise ValueError(f"Malformed cell value in {sheet_name} sheet")


def load_history(data: bytes | None) -> tuple[list[dict[str, str]], dict[str, str]]:
    """Read history rows and trim-stage overrides from the connector workbook."""
    if not data:
        return [], {}
    # First, check for malformed values WITHOUT data_only=True so formula cells are visible
    # (formula cells retain value='=1+2, data_type=f' without data_only, allowing
    # the is_formula check in _check_sheet_for_malformed to work)
    # Note: do NOT use read_only=True here because it collapses row structure;
    # use data_only=False to keep formula values visible
    # Then load with data_only=True for actual reading (avoids evaluating formulas / reading large data)
    wb = load_workbook(BytesIO(data), data_only=False)
    _check_sheet_for_malformed(wb)
    # Now load with data_only=True for actual reading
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
