"""Automatic results. A line declaration, order status and issued quantity have different scopes."""

from collections import Counter
from datetime import date
import re

RESULTS = {
    "R": "achieved",
    "SWR": "partial",
    "NR": "not_achieved",
    "NA": "not_applicable",
}
STAGE_RESULT = {
    "received": "achieved",
    "missing": "not_achieved",
    "na": "not_applicable",
    "unknown": "unknown",
}
EXPLICIT = {"CARTON": "Carton box", "STIFFENER": "Stiffener", "PALLET": "Pallet"}


def amount(x):
    return int(x) if type(x) in (int, float) and x >= 0 and int(x) == x else None


def assess(p, master, today):
    """Classify each plan once, without asking for manual evidence."""
    alerts = set(p["warnings"])
    issues = set()
    result = RESULTS.get(p["code"], "unknown")
    p["factory_result"] = result
    review = p["review"]
    p["latest_comment"] = p["history"][-1]["comment"] if p["history"] else None
    # The archive has a different, inconsistent header. Do not treat archive columns 19–21 as current SKU counts.
    archived = bool(p["master_refs"] and p["master_refs"][0][0] == "completed2")
    if archived:
        alerts.add("archived_order_reference")
    total, done, left = [
        amount(master.get(i)) if not archived else None for i in (18, 19, 20)
    ]
    if (
        total is not None
        and done is not None
        and (done > total or left is not None and done + left != total)
    ):
        issues.add("sku_totals_disagree")
    if total and done is not None and left is None and done <= total:
        left = total - done
    p["order_skus"] = {"total": total, "achieved": done, "pending": left}
    order_items = [
        name for key, name in EXPLICIT.items() if key in review and "PEN" in review
    ]
    p["pending"]["order_items"] = order_items
    # Never expand “all received” or a plan code into individual receipt events.
    bom_pending = set()
    for name, entries in p["matrix"].items():
        for e in entries:
            text = e["status"].strip(". ")
            positive = bool(e["receipt"] and e["receipt"] <= today) or text in (
                "R",
                "RECEIVED",
                "ALL RECEIVED",
                "COMPLETED",
            )
            negative = text in ("NR", "NOT RECEIVED", "PENDING")
            if positive and negative:
                issues.add("bom_item_conflict")
            if e["receipt"] and e["receipt"] > today:
                positive = False
                issues.add("future_bom_receipt")
            e["item_result"] = (
                "conflict"
                if positive and negative
                else (
                    "not_received"
                    if negative
                    else (
                        "received"
                        if positive
                        else "not_applicable" if text == "NA" else "unknown"
                    )
                )
            )
            if negative:
                bom_pending.add(name)
            if name in order_items and positive:
                issues.add("item_vs_order_review")
    p["pending"]["bom_items"] = sorted(bom_pending)
    master_missing = [k for k, v in p["stages"].items() if v["master"] == "missing"]
    p["order_pending"] = bool(
        master_missing
        or order_items
        or bom_pending
        or (left or 0) > 0
        or "PENDING" in review
        or review == "HOLD"
    )
    if review == "COMPLETED" and p["order_pending"]:
        issues.add("master_completion_conflict")
    if result == "achieved" and p["order_pending"]:
        issues.add("factory_received_order_open")
    if not p["articles"] and result == "achieved":
        issues.add("no_running_match")
    if result == "unknown":
        issues.add("no_factory_code" if not p["code"] else "invalid_factory_code")
    if review in ("CANCELLED", "HOLD"):
        issues.add("order_" + review.lower())
    for flag in alerts:
        if "conflict" in flag or flag in (
            "completed_vs_pending",
            "confirm_order_split",
            "invalid_commit_sequence",
        ):
            issues.add(flag)
    if len(p["commit_dates"]) > 1:
        issues.add("different_commitments")
    if len(p["pp_dates"]) > 1:
        issues.add("different_pp_dates")
    if len(p["master_refs"]) > 1:
        issues.add("ambiguous_master")
    if result in ("partial", "not_achieved") and not p["commit_dates"]:
        issues.add("missing_commitment")
    if p["order_pending"] and (not p["commit_dates"]):
        issues.add("missing_commitment")
    if result == "not_applicable" and p["order_pending"]:
        issues.add("order_open_na_line")
    p["reported_gaps"] = []
    for stage, v in p["stages"].items():
        # line remains the independent, quantity-supported status for downstream systems.
        v["reported"] = STAGE_RESULT[v["factory"]]
        if v["factory"] == "missing":
            p["reported_gaps"].append(stage)
        if v["line"] in ("covered", "at_line", "short"):
            v["result"] = "not_achieved" if v["line"] == "short" else "achieved"
            v["basis"] = "quantity_record"
            if v["line"] in ("covered", "at_line") and v["factory"] == "missing":
                issues.add(stage + "_line_conflict")
        else:
            v["result"] = v["reported"]
            v["basis"] = "factory" if v["factory"] != "unknown" else "unavailable"
        v["order_indicator"] = STAGE_RESULT[v["master"]]
    # No quantity-based or cutting decision from the sewing/packing plan alone.
    p["quantity_ready"] = None
    physical = [v["line"] for v in p["stages"].values() if v["factory"] != "na"]
    if "short" in physical:
        p["quantity_ready"] = False
    elif physical and all(x in ("covered", "at_line") for x in physical):
        p["quantity_ready"] = True
    # A known missing stage is still a follow-up even if another source disagrees.
    p["decision"] = result
    if result == "achieved" and (
        p["order_pending"]
        or any("conflict" in f for f in issues)
        or review == "CANCELLED"
        or "confirm_order_split" in issues
        or "ambiguous_master" in issues
        or "sku_totals_disagree" in issues
        or "no_running_match" in issues
    ):
        p["decision"] = "review"
    if result == "unknown":
        p["decision"] = "review"
    if p["quantity_ready"] is False:
        p["decision"] = "not_achieved"
    p["exceptions"] = sorted(issues)
    p["warnings"] = sorted(alerts | issues)
    # Time since an order commitment is a follow-up clock. No implied historical delivery date.
    delta = p["days_since_commit"]
    if "invalid_commit_sequence" in issues:
        delta = None
    p["overdue_days"] = (
        max(0, delta)
        if delta is not None and (p["reported_gaps"] or p["quantity_ready"] is False)
        else None
    )
    p["order_overdue_days"] = (
        max(0, delta) if delta is not None and p["order_pending"] else None
    )
    p["days_to_plan"] = (date.fromisoformat(p["date"]) - date.fromisoformat(today)).days
    p["commit_after_plan_days"] = (
        max(0, -delta - p["days_to_plan"])
        if delta is not None and (p["reported_gaps"] or p["order_pending"])
        else None
    )
    p["risk"] = (
        "commit_after_plan"
        if p["commit_after_plan_days"]
        else (
            "due_or_started"
            if p["days_to_plan"] <= 0 and p["reported_gaps"]
            else (
                "open"
                if p["reported_gaps"]
                else "review" if p["decision"] == "review" else None
            )
        )
    )
    owner = reason = None
    held = p["held_by"]
    if result == "not_applicable" and not issues:
        pass
    elif (
        "no_running_match" in issues
        or "confirm_order_split" in issues
        or "invalid_factory_code" in issues
        or "ambiguous_master" in issues
    ):
        owner, reason = "ppc", "Reconcile the source plan and order identity"
    elif p["quantity_ready"] is False:
        owner, reason = "stores", "Check the recorded issue and outstanding allocation"
    elif (
        not p["reported_gaps"]
        and p["decision"] in ("achieved", "not_applicable")
        and not p["order_pending"]
    ):
        pass
    elif p["order_pending"] and re.search(
        r"MERCH|APPROVAL PENDING|AWAITING APPROVAL", held
    ):
        owner, reason = "merchandising", "Check approval or BOM hold"
    elif p["order_pending"] and (
        master_missing
        or order_items
        or bom_pending
        or re.search(r"PURCHASE|PO TO BE|IN TRANSIT|DELIVERY", held)
    ):
        owner, reason = "purchase", "Check outstanding supply and delivery date"
    elif p["reported_gaps"] and (
        review == "COMPLETED"
        or any(p["stages"][k]["master"] == "received" for k in p["reported_gaps"])
    ):
        owner, reason = (
            "stores",
            "Reconcile the factory code with stores receipt and issue records",
        )
    elif p["order_pending"]:
        owner, reason = "purchase", "Check open order status and affected articles"
    elif result == "unknown":
        owner, reason = "ppc", "No usable factory trims status"
    elif p["reported_gaps"]:
        owner, reason = "stores", "Locate the outstanding line issue"
    elif p["decision"] == "review":
        owner, reason = "ppc", "Reconcile the source discrepancy"
    person = p["people"].get(owner)
    p["follow_up"] = dict(department=owner, person=person, reason=reason)
    if owner:
        scope = ", ".join(p["reported_gaps"]) or "trim status"
        context = (
            f"{p['location']} {p['line']} / {p['date']} / {p['buyer']} / {p['order']}"
        )
        age = (
            p["overdue_days"]
            if p["overdue_days"] is not None
            else p["order_overdue_days"]
        )
        timing = f"Order commitment was {age} days ago." if age else ""
        if p["commit_after_plan_days"]:
            timing += (
                f" Commitment falls {p['commit_after_plan_days']} days after the plan."
            )
        if "different_commitments" in issues:
            timing = "Commitment dates disagree."
        p["follow_up"][
            "question"
        ] = f"{context} • {scope}. {timing} {reason}. Which items remain open and when will the line receive them?"
    else:
        p["follow_up"]["question"] = None


def summarize(rows, week):
    return dict(
        week=week,
        entries=len(rows),
        factory=dict(Counter(p["factory_result"] for p in rows)),
        decision=dict(Counter(p["decision"] for p in rows)),
        by_stage={
            stage: dict(Counter(p["stages"][stage]["result"] for p in rows))
            for stage in ("cutting", "sewing", "packing")
        },
        reported_gap_entries=sum(bool(p["reported_gaps"]) for p in rows),
        commit_after_plan=sum(bool(p["commit_after_plan_days"]) for p in rows),
        overdue_entries=sum(bool(p["overdue_days"]) for p in rows),
        exceptions=sum(bool(p["exceptions"]) for p in rows),
    )


def rank(row):
    return (
        not bool(row["reported_gaps"]),
        row["date"],
        -(row["overdue_days"] or 0),
        row["location"],
        row["line"],
    )
