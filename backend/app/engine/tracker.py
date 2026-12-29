"""PO tracker: five checks per article, read against the ex-factory date.

Checks: WH qty (+ fabric), cutting vs trims, stitching vs trims,
packing vs PO qty (and vs packing target), ex-factory and ageing.
All thresholds live in RULES so they are easy to change.
"""

from __future__ import annotations

import datetime as dt
import re
from typing import Any

from .trims import norm

RULES: dict[str, Any] = {
    "ex_watch_days": 14,
    "ex_risk_days": 7,
    "pace_watch": 20,
    "pace_breach": 35,
    "fabric_ready": ("OK", "READY", "RECEIVED", "COMPLETED", "DONE", "AVAILABLE", "APPROVED"),
    "fabric_hold": ("HOLD", "PEND", "PART", "WAIT", "NOT", "NO", "BLOCK", "SHORT", "CANCEL", "DELAY"),
}

TRIM_STAGE_RULES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("cutting", ("CUT", "KNIFE", "MARKER", "PLOT", "PATTERN", "FUSING", "INTERLIN")),
    (
        "stitching",
        (
            "SEW", "STITCH", "THREAD", "BUTTON", "ZIP", "SNAP", "RIVET", "EYELET",
            "ELASTIC", "CORD", "DRAW", "LABEL", "CARE", "SIZE", "WASH", "EMBROID",
            "PRINT", "PATCH", "BADGE",
        ),
    ),
    (
        "packing",
        (
            "PACK", "POLY", "BAG", "CARTON", "HANGER", "STICKER", "PRICE", "BARCODE",
            "TAG", "TAPE", "MARK", "TISSUE", "BOX", "PIN", "CLIP",
        ),
    ),
)

STAGES = ("cutting", "stitching", "packing")
RANK = {"ok": 0, "info": 1, "unknown": 2, "watch": 3, "breach": 4}


def _date(value: str | None) -> dt.date | None:
    if not value:
        return None
    try:
        return dt.date.fromisoformat(str(value)[:10])
    except ValueError:
        return None


def _num(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return float(value)


def _worst(states: list[str]) -> str:
    return max(states, key=lambda s: RANK.get(s, 0)) if states else "ok"


def classify_trim_group(name: str, overrides: dict[str, str] | None = None) -> str:
    """Map a BOM trim group name to cutting, stitching or packing.

    Order: explicit override (from the TrimStages sheet), then keywords,
    then 'unknown' (counted for both cutting and stitching).
    """
    text = str(name or "").strip()
    if overrides:
        chosen = overrides.get(text.lower()) or overrides.get(text)
        if chosen in STAGES:
            return chosen
    upper = text.upper()
    for stage, words in TRIM_STAGE_RULES:
        if any(w in upper for w in words):
            return stage
    return "unknown"


def trim_stage_map(articles: list[dict[str, Any]], overrides: dict[str, str] | None = None) -> dict[str, str]:
    names: set[str] = set()
    for a in articles:
        for g in (a.get("coverage") or {}).get("groups") or []:
            n = str(g.get("trim_group") or "").strip()
            if n:
                names.add(n)
    result = {n: classify_trim_group(n, overrides) for n in sorted(names, key=str.lower)}
    if overrides:
        for key in overrides:
            kl = key.lower()
            if kl not in result:
                result[kl] = classify_trim_group(kl, overrides)
    return result


def _stage_trim_state(
    a: dict[str, Any], stage: str, overrides: dict[str, str] | None
) -> dict[str, Any]:
    groups = (a.get("coverage") or {}).get("groups") or []
    picked: list[dict[str, Any]] = []
    for g in groups:
        cls = classify_trim_group(g.get("trim_group") or "", overrides)
        applies = cls == stage or (cls == "unknown" and stage in ("cutting", "stitching"))
        if applies:
            picked.append(g)
    if not picked:
        return {"state": "none", "missing": 0, "partial": 0, "covered": 0, "groups": []}
    missing = sum(1 for g in picked if g.get("status") == "missing")
    partial = sum(1 for g in picked if g.get("status") == "partial")
    covered = sum(1 for g in picked if g.get("status") in ("covered", "over"))
    state = "missing" if missing else "partial" if partial else "covered"
    return {
        "state": state,
        "missing": missing,
        "partial": partial,
        "covered": covered,
        "groups": [
            {"trim_group": g.get("trim_group"), "status": g.get("status"), "required": g.get("required"), "received": g.get("received")}
            for g in picked
        ],
    }


def _stage_check(
    stage: str,
    qty: float | None,
    ordered: float | None,
    trims: dict[str, Any],
    expected_pct: float | None,
    ex_overdue: bool,
    days_to_ex: int | None,
    alerts: list[dict[str, Any]],
) -> dict[str, Any]:
    qty_n = qty or 0.0
    pct = round(qty_n * 100 / ordered) if ordered else None
    states: list[str] = []
    alert_key = "cut" if stage == "cutting" else "stitch"
    name = "Cutting" if stage == "cutting" else "Stitching"
    active = qty_n > 0

    trim_state = trims["state"]
    if active and trim_state in ("missing", "partial"):
        states.append("breach")
        alerts.append({
            "key": f"{alert_key}_started_no_trim",
            "label": f"{name} started without trim cover",
            "severity": "breach",
            "detail": f"{name} {int(qty_n)} of {int(ordered or 0)}. Trims {trim_state}.",
        })
    elif active and trim_state == "covered":
        states.append("ok")
    elif trim_state == "missing":
        urgent = ex_overdue or (days_to_ex is not None and days_to_ex <= RULES["ex_watch_days"])
        states.append("breach" if ex_overdue else "watch" if urgent else "unknown")
        if urgent:
            alerts.append({
                "key": f"{alert_key}_trim_missing",
                "label": f"{name} trims missing",
                "severity": "breach" if ex_overdue else "watch",
                "detail": f"{trims['missing']} trim group(s) missing for {name}.",
            })
    elif trim_state == "partial":
        states.append("watch")
        alerts.append({
            "key": f"{alert_key}_trim_partial",
            "label": f"{name} trims partial",
            "severity": "watch",
            "detail": f"{trims['partial']} trim group(s) partial for {name}.",
        })
    elif trim_state == "none":
        states.append("ok")

    # Pace against the PP to EX window.
    if ordered and pct is not None:
        if qty_n >= ordered:
            states.append("ok")
        elif expected_pct is not None:
            behind = expected_pct - pct
            if behind >= RULES["pace_breach"]:
                states.append("breach")
                alerts.append({
                    "key": f"{alert_key}_behind",
                    "label": f"{name} behind plan",
                    "severity": "breach",
                    "detail": f"{name} {pct}% against expected {round(expected_pct)}%.",
                })
            elif behind >= RULES["pace_watch"]:
                states.append("watch")
                alerts.append({
                    "key": f"{alert_key}_behind",
                    "label": f"{name} behind plan",
                    "severity": "watch",
                    "detail": f"{name} {pct}% against expected {round(expected_pct)}%.",
                })
            else:
                states.append("info" if qty_n == 0 else "ok")
        else:
            states.append("info" if qty_n == 0 else "ok")

    state = _worst(states)
    label = (
        "Complete" if ordered and qty_n >= ordered
        else "Not started" if qty_n <= 0
        else f"{int(qty_n)}/{int(ordered or 0)}"
    )
    return {
        "state": state,
        "qty": qty_n,
        "ordered": ordered,
        "pct": pct,
        "expected_pct": round(expected_pct) if expected_pct is not None else None,
        "label": label,
        "trims": trims,
    }


def article_tracker(
    a: dict[str, Any], today: dt.date, overrides: dict[str, str] | None = None
) -> dict[str, Any]:
    alerts: list[dict[str, Any]] = []
    ordered = _num(a.get("ordered"))
    wh = _num(a.get("wh_qty"))
    packed = _num(a.get("packed"))
    packed_target = _num(a.get("packed_target"))
    goods_ready = _num(a.get("goods_ready"))
    shipped = _num(a.get("shipped"))
    cutting = _num(a.get("cutting"))
    sewing = _num(a.get("sewing"))
    ageing = a.get("ageing") or {}
    ex_date = _date(a.get("ex_factory") or a.get("ex"))
    pp_date = _date(a.get("pp"))
    ex_overdue = bool(ageing.get("ex_overdue"))
    days_to_ex = (ex_date - today).days if ex_date else None
    shipped_done = bool(ageing.get("shipped")) or (
        ordered is not None and ordered > 0 and shipped is not None and shipped >= ordered
    )
    ex_overdue = ex_overdue and not shipped_done

    # Expected progress from PP to EX.
    expected_pct: float | None = None
    if pp_date and ex_date and ex_date > pp_date:
        span = (ex_date - pp_date).days
        elapsed = (today - pp_date).days
        expected_pct = max(0.0, min(100.0, elapsed * 100 / span))

    checks: dict[str, Any] = {}

    # 1. Warehouse and fabric.
    if ordered is None or wh is None:
        wh_state, wh_label, shortfall = "unknown", "No WH qty", None
    elif wh <= 0:
        wh_state, wh_label, shortfall = "breach", "WH zero", ordered
        alerts.append({"key": "wh_short", "label": "WH qty zero", "severity": "breach", "detail": f"WH 0 of {int(ordered)}."})
    elif wh < ordered:
        shortfall = ordered - wh
        wh_state, wh_label = "breach", f"Short {int(shortfall)}"
        alerts.append({"key": "wh_short", "label": "WH qty short", "severity": "breach", "detail": f"WH {int(wh)} of {int(ordered)}."})
    else:
        wh_state, wh_label, shortfall = "ok", "WH ok", 0
    checks["wh"] = {"state": wh_state, "label": wh_label, "wh_qty": wh, "ordered": ordered, "shortfall": shortfall}

    fabric_raw = a.get("fabric_status")
    fabric_text = str(fabric_raw).strip() if fabric_raw is not None else ""
    upper = fabric_text.upper()
    tokens = set(re.split(r"[^A-Z0-9]+", upper))

    def _has(words: tuple[str, ...]) -> bool:
        return any(any(tok.startswith(w) for tok in tokens) for w in words)

    if not upper:
        fabric_state, fabric_label = "unknown", "No fabric status"
    elif _has(RULES["fabric_hold"]):
        fabric_state, fabric_label = "watch", "Fabric hold"
        alerts.append({"key": "fabric_not_ready", "label": "Fabric not ready", "severity": "watch", "detail": fabric_text})
    elif _has(RULES["fabric_ready"]):
        fabric_state, fabric_label = "ok", "Fabric ok"
    else:
        fabric_state, fabric_label = "breach", "Fabric not ready"
        alerts.append({"key": "fabric_not_ready", "label": "Fabric not ready", "severity": "breach", "detail": fabric_text})
    fabric_date = _date(a.get("wh_issue_date")) or _date(a.get("wh_commit"))
    if fabric_date and ex_date and fabric_date > ex_date:
        fabric_state = _worst([fabric_state, "watch"])
        alerts.append({"key": "fabric_after_ex", "label": "Fabric date after EX", "severity": "watch", "detail": f"Fabric date {fabric_date.isoformat()} after EX {ex_date.isoformat()}."})
    checks["fabric"] = {"state": fabric_state, "label": fabric_label, "status": fabric_text or None, "date": fabric_date.isoformat() if fabric_date else None}

    # 2 and 3. Cutting and stitching against their trims.
    cut_trims = _stage_trim_state(a, "cutting", overrides)
    st_tx = _stage_trim_state(a, "stitching", overrides)
    checks["cutting"] = _stage_check("cutting", cutting, ordered, cut_trims, expected_pct, ex_overdue, days_to_ex, alerts)
    checks["stitching"] = _stage_check("stitching", sewing, ordered, st_tx, expected_pct, ex_overdue, days_to_ex, alerts)
    if cutting is not None and sewing is not None and sewing > cutting > 0:
        alerts.append({"key": "stitch_above_cut", "label": "Stitching above cutting", "severity": "watch", "detail": f"Stitched {int(sewing)} above cut {int(cutting)}."})
        checks["stitching"]["state"] = _worst([checks["stitching"]["state"], "watch"])

    # 4. Packing: against PO qty and against the packing target.
    def packing_side(base: float | None, target: float | None, key: str, what: str) -> dict[str, Any]:
        if target is None or target <= 0 or base is None:
            return {"state": "unknown", "label": "No target", "pct": None, "target": target, "shortfall": None}
        pct = round(base * 100 / target)
        if base >= target:
            return {"state": "ok", "label": f"{int(base)}/{int(target)}", "pct": pct, "target": target, "shortfall": 0}
        shortfall = target - base
        urgent = ex_overdue or (days_to_ex is not None and days_to_ex <= RULES["ex_risk_days"])
        state = "breach" if urgent and ex_overdue else "watch" if (urgent or base > 0) else "info"
        if urgent:
            alerts.append({
                "key": key,
                "label": f"Packing short ({what})",
                "severity": "breach" if ex_overdue else "watch",
                "detail": f"Packed {int(base)} of {int(target)} ({what}).",
            })
        return {"state": state, "label": f"{int(base)}/{int(target)}", "pct": pct, "target": target, "shortfall": shortfall}

    vs_po = packing_side(packed, ordered, "pack_short", "PO qty")
    vs_target = packing_side(packed, packed_target, "pack_short_target", "packing target")
    pack_state = _worst([vs_po["state"], vs_target["state"]])
    if goods_ready is not None and ordered and goods_ready < ordered and ex_overdue and not shipped_done:
        pack_state = _worst([pack_state, "breach"])
        alerts.append({"key": "goods_not_ready", "label": "Goods not ready past EX", "severity": "breach", "detail": f"Goods ready {int(goods_ready)} of {int(ordered)}."})
    checks["packing"] = {"state": pack_state, "vs_po": vs_po, "vs_target": vs_target, "packed": packed, "goods_ready": goods_ready}

    disc = (a.get("discrepancy") or {}).get("kind")
    if disc in ("shortfall", "zero", "missing"):
        alerts.append({"key": "packed_above_wh", "label": "Packed above WH qty", "severity": "breach", "detail": f"WH discrepancy: {disc}."})
        checks["wh"]["state"] = _worst([checks["wh"]["state"], "breach"])

    # 5. Ex-factory and ageing.
    if shipped_done:
        ex_state, ex_label = "ok", "Shipped"
    elif not ex_date:
        ex_state, ex_label = "unknown", "No EX"
    elif ex_overdue:
        ex_state, ex_label = "breach", f"Late +{abs(int(ageing.get('ex_days') or 0))}d"
        alerts.append({"key": "ex_overdue", "label": "Ex-factory overdue", "severity": "breach", "detail": f"EX {ex_date.isoformat()} passed, not shipped."})
    elif days_to_ex is not None and days_to_ex <= RULES["ex_risk_days"]:
        incomplete = (ordered or 0) > 0 and (
            (packed or 0) < ordered or (cutting or 0) < ordered or (sewing or 0) < ordered
        )
        if incomplete:
            ex_state, ex_label = "watch", "Due today" if days_to_ex == 0 else f"In {days_to_ex}d"
            alerts.append({"key": "ex_at_risk", "label": "Ex-factory at risk", "severity": "watch", "detail": f"EX in {days_to_ex} day(s), steps incomplete."})
        else:
            ex_state, ex_label = "info", "Due today" if days_to_ex == 0 else f"In {days_to_ex}d"
    elif days_to_ex is not None:
        ex_state, ex_label = "info", f"In {days_to_ex}d"
    else:
        ex_state, ex_label = "unknown", "No EX"
    checks["ex"] = {
        "state": ex_state,
        "label": ex_label,
        "days_to_ex": days_to_ex,
        "ex_days": ageing.get("ex_days"),
        "ex_overdue": ex_overdue,
        "shipped": shipped_done,
    }

    # Match problems.
    if a.get("bom_match") == "missing":
        alerts.append({"key": "no_bom", "label": "No BOM match", "severity": "unknown", "detail": "Article not found in BOM."})
    elif a.get("bom_match") == "ambiguous":
        alerts.append({"key": "ambiguous_bom", "label": "Ambiguous BOM match", "severity": "watch", "detail": f"{a.get('bom_rows')} BOM rows match."})
    if a.get("master_match") == "missing" and a.get("bom_match") != "missing":
        alerts.append({"key": "no_master", "label": "No trims master match", "severity": "watch", "detail": "Order not found in trims master."})

    # Overall state: worst check, but a data gap (unknown) never hides a good status.
    overall = "ok" if shipped_done else _worst([c["state"] for c in checks.values()])
    return {
        "state": overall,
        "checks": checks,
        "alerts": [] if shipped_done else alerts,
        "ageing": {"pp_days": ageing.get("days"), "pp_bucket": ageing.get("bucket")},
    }


def enrich(
    rows: list[dict[str, Any]], as_of: str | None = None, overrides: dict[str, str] | None = None
) -> list[dict[str, Any]]:
    """Add a `tracker` block to each article row. `as_of` is an ISO date."""
    today = _date(as_of) or dt.datetime.now(
        dt.timezone(dt.timedelta(hours=5, minutes=30))
    ).date()
    out: list[dict[str, Any]] = []
    for row in rows:
        item = dict(row)
        item["tracker"] = article_tracker(row, today, overrides)
        out.append(item)
    return out


def po_key(a: dict[str, Any]) -> str:
    return f"{norm(a.get('buyer'))}|{norm(a.get('po'))}"


def po_rollup(rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Group enriched articles by buyer and PO. Sums quantities; worst state wins."""
    buckets: dict[str, dict[str, Any]] = {}
    for a in rows:
        key = po_key(a)
        b = buckets.get(key)
        if b is None:
            b = buckets[key] = {
                "key": key,
                "buyer": a.get("buyer"),
                "po": a.get("po"),
                "articles": 0,
                "ordered": 0.0,
                "cutting": 0.0,
                "sewing": 0.0,
                "packed": 0.0,
                "shipped": 0.0,
                "states": [],
                "alerts": [],
                "ex": None,
                "pp": None,
                "ex_days": None,
                "pp_days": None,
                "pp_bucket": None,
                "ex_overdue": False,
            }
        b["articles"] += 1
        for field in ("ordered", "cutting", "sewing", "packed", "shipped"):
            b[field] += _num(a.get(field)) or 0.0
        tr = a.get("tracker") or {}
        b["states"].append(tr.get("state") or "ok")
        for alert in tr.get("alerts") or []:
            b["alerts"].append({
                "key": f"{a.get('tracker_key') or a.get('id')}|{alert['key']}",
                "article_id": a.get("id"),
                "po": a.get("po"),
                "buyer": a.get("buyer"),
                "article": a.get("article"),
                "design_no": a.get("design_no"),
                "alert": alert["key"],
                "label": alert["label"],
                "severity": alert["severity"],
                "detail": alert["detail"],
            })
        for field in ("ex", "pp"):
            val = a.get(field)
            if val and (b[field] is None or val < b[field]):
                b[field] = val
        if a.get("ageing", {}).get("ex_overdue"):
            b["ex_overdue"] = True
            b["ex_days"] = a["ageing"].get("ex_days")
        if b["pp_days"] is None:
            b["pp_days"] = a.get("ageing", {}).get("days")
            b["pp_bucket"] = a.get("ageing", {}).get("bucket")
    out: list[dict[str, Any]] = []
    for b in buckets.values():
        worst = _worst(b.pop("states"))
        alerts = b["alerts"]
        seen: set[str] = set()
        deduped = []
        for al in alerts:
            if al["alert"] in seen:
                continue
            seen.add(al["alert"])
            deduped.append(al)
        b["alerts"] = deduped
        b["state"] = worst
        b["breach"] = sum(1 for al in deduped if al["severity"] == "breach")
        b["watch"] = sum(1 for al in deduped if al["severity"] == "watch")
        out.append(b)
    out.sort(key=lambda r: (r["ex"] is None, r["ex"] or "", norm(r["po"])))
    return out
