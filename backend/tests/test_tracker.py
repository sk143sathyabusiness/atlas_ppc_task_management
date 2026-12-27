import datetime as dt

import pytest
from fastapi.testclient import TestClient

from app.engine.tracker import article_tracker, classify_trim_group, enrich, po_rollup
from app.main import create_app
from app.services import alert_history
from app.services.engine_service import TrimsEngineService

TODAY = dt.date(2026, 12, 26)


def _article(**overrides):
    base = {
        "id": "ART1",
        "buyer": "BUYER",
        "po": "PO1",
        "article": "ART1",
        "design_no": "D1",
        "pp": "2026-12-01",
        "ex_factory": "2027-01-05",
        "ordered": 100,
        "wh_qty": 100,
        "fabric_status": "OK",
        "cutting": 100,
        "sewing": 100,
        "packed": 100,
        "packed_target": 100,
        "goods_ready": 100,
        "shipped": 0,
        "discrepancy": {"kind": "ok"},
        "bom_match": "unique",
        "bom_rows": 1,
        "master_match": "unique",
        "coverage": {
            "status": "covered",
            "groups": [
                {"trim_group": "CUTTING KNIFE", "required": 1, "received": 1, "status": "covered"},
                {"trim_group": "SEWING THREAD", "required": 10, "received": 10, "status": "covered"},
                {"trim_group": "POLY BAG", "required": 100, "received": 100, "status": "covered"},
            ],
        },
        "ageing": {"days": 25, "bucket": "15-30", "ex_days": -10, "ex_overdue": False, "shipped": False},
    }
    base.update(overrides)
    return base


def test_trim_group_keywords_and_overrides():
    assert classify_trim_group("CUTTING KNIFE") == "cutting"
    assert classify_trim_group("SEWING THREAD") == "stitching"
    assert classify_trim_group("POLY BAG") == "packing"
    assert classify_trim_group("UNLISTED ITEM") == "unknown"
    assert classify_trim_group("POLY BAG", {"poly bag": "stitching"}) == "stitching"


def test_clean_article_has_all_checks_ok():
    t = article_tracker(_article(), TODAY)
    assert t["state"] in ("ok", "info")
    assert t["alerts"] == []
    for name in ("wh", "fabric", "cutting", "stitching", "packing", "ex"):
        assert t["checks"][name]["state"] in ("ok", "info")


def test_wh_short_and_zero():
    t = article_tracker(_article(wh_qty=60), TODAY)
    assert t["checks"]["wh"]["state"] == "breach"
    assert t["checks"]["wh"]["shortfall"] == 40
    assert any(a["key"] == "wh_short" for a in t["alerts"])
    t0 = article_tracker(_article(wh_qty=0), TODAY)
    assert t0["checks"]["wh"]["label"] == "WH zero"
    assert any(a["key"] == "wh_short" for a in t0["alerts"])


def test_fabric_states():
    assert article_tracker(_article(fabric_status=""), TODAY)["checks"]["fabric"]["state"] == "unknown"
    assert article_tracker(_article(fabric_status="PENDING"), TODAY)["checks"]["fabric"]["state"] == "watch"
    assert article_tracker(_article(fabric_status="NOT BOOKED"), TODAY)["checks"]["fabric"]["state"] == "watch"
    assert article_tracker(_article(fabric_status="REJECTED"), TODAY)["checks"]["fabric"]["state"] == "breach"
    late = article_tracker(_article(wh_commit="2027-01-20"), TODAY)
    assert any(a["key"] == "fabric_after_ex" for a in late["alerts"])


def test_cutting_started_without_trim_is_breach():
    groups = [
        {"trim_group": "CUTTING KNIFE", "required": 1, "received": 0, "status": "missing"},
        {"trim_group": "SEWING THREAD", "required": 10, "received": 10, "status": "covered"},
    ]
    t = article_tracker(_article(cutting=20, coverage={"status": "missing", "groups": groups}), TODAY)
    assert t["checks"]["cutting"]["state"] == "breach"
    assert any(a["key"] == "cut_started_no_trim" for a in t["alerts"])
    # stitching trims are covered, so no trim alert for stitching
    assert not any(a["key"] == "stitch_started_no_trim" for a in t["alerts"])


def test_stitching_trim_missing_near_ex_is_watch():
    groups = [
        {"trim_group": "SEWING THREAD", "required": 10, "received": 0, "status": "missing"},
    ]
    t = article_tracker(
        _article(cutting=0, sewing=0, ex_factory="2027-01-02", coverage={"status": "missing", "groups": groups}),
        TODAY,
    )
    # sewing not started, so pace is also behind; trim alert itself is a watch
    assert any(a["key"] == "stitch_trim_missing" and a["severity"] == "watch" for a in t["alerts"])


def test_pace_behind_plan():
    t = article_tracker(_article(cutting=55, sewing=100, packed=100, ex_factory="2026-12-31"), TODAY)
    assert t["checks"]["cutting"]["state"] == "watch"
    assert any(a["key"] == "cut_behind" and a["severity"] == "watch" for a in t["alerts"])
    late = article_tracker(_article(cutting=0, sewing=100, packed=100, ex_factory="2026-12-31"), TODAY)
    assert late["checks"]["cutting"]["state"] == "breach"
    assert any(a["key"] == "cut_behind" and a["severity"] == "breach" for a in late["alerts"])


def test_packing_short_against_po_and_target():
    t = article_tracker(
        _article(packed=60, packed_target=80, ex_factory="2026-12-28", goods_ready=60), TODAY
    )
    packing = t["checks"]["packing"]
    assert packing["vs_po"]["shortfall"] == 40
    assert packing["vs_target"]["shortfall"] == 20
    assert packing["state"] == "watch"
    assert {a["key"] for a in t["alerts"]} >= {"pack_short", "pack_short_target"}


def test_ex_overdue_is_breach_unless_shipped():
    ageing = {"days": 40, "bucket": "31-45", "ex_days": 4, "ex_overdue": True, "shipped": False}
    t = article_tracker(_article(packed=80, goods_ready=80, ageing=ageing), TODAY)
    assert t["checks"]["ex"]["state"] == "breach"
    assert any(a["key"] == "ex_overdue" for a in t["alerts"])
    shipped_ageing = {**ageing, "shipped": True}
    t2 = article_tracker(_article(shipped=100, ageing=shipped_ageing), TODAY)
    assert t2["checks"]["ex"]["state"] == "ok"
    assert not any(a["key"] == "ex_overdue" for a in t2["alerts"])


def test_bom_missing_and_discrepancy_alerts():
    t = article_tracker(_article(bom_match="missing", bom_rows=0, discrepancy={"kind": "shortfall"}), TODAY)
    keys = {a["key"] for a in t["alerts"]}
    assert "no_bom" in keys
    assert "packed_above_wh" in keys


def test_enrich_and_po_rollup_sums_quantities():
    a1 = _article()
    a2 = _article(id="ART2", article="ART2", ordered=50, cutting=50, sewing=50, packed=50, packed_target=50, wh_qty=50, goods_ready=50)
    rows = enrich([a1, a2], "2026-12-26")
    assert all("tracker" in r for r in rows)
    pos = po_rollup(rows)
    assert len(pos) == 1
    assert pos[0]["articles"] == 2
    assert pos[0]["ordered"] == 150
    assert pos[0]["packed"] == 150


def test_alert_history_roundtrip_and_merge():
    alerts = [{
        "key": "ART1|wh_short", "article_id": "ART1", "po": "PO1", "buyer": "BUYER",
        "article": "ART1", "alert": "wh_short", "label": "WH qty short",
        "severity": "breach", "detail": "WH 60 of 100.",
    }]
    rows, _ = alert_history.merge([], alerts, "2026-12-26")
    assert rows[0]["state"] == "open" and rows[0]["first_seen"] == "2026-12-26"
    rows, _ = alert_history.merge(rows, alerts, "2026-12-27")
    assert rows[0]["state"] == "open" and rows[0]["last_checked"] == "2026-12-27"
    rows, _ = alert_history.merge(rows, [], "2026-12-28")
    assert rows[0]["state"] == "resolved" and rows[0]["resolved_at"] == "2026-12-28"
    rows, _ = alert_history.merge(rows, alerts, "2026-12-29")
    assert len(rows) == 2  # old resolved row kept, new event opened
    data = alert_history.build_workbook(rows, {"Cutting Knife": "packing"})
    loaded, overrides = alert_history.load_history(data)
    assert len(loaded) == 2
    assert loaded[0]["key"] == "ART1|wh_short"
    assert overrides == {"cutting knife": "packing"}


KEY = {"X-Atlas-Key": "test-secret"}
A = {**KEY, "X-Atlas-User": "alice"}


@pytest.fixture
def api(monkeypatch):
    monkeypatch.setenv("ATLAS_SERVICE_KEY", "test-secret")
    with TestClient(create_app()) as client:
        yield client


def test_tracker_endpoints(api, monkeypatch):
    a = _article(wh_qty=60, tracker=None)
    snap = ([(3, {})], [], {}, {})
    monkeypatch.setattr("app.services.engine_service.ingest", lambda *args: snap)
    monkeypatch.setattr("app.services.engine_service.report", lambda data, **kw: {"rows": [], "summary": []})
    monkeypatch.setattr("app.api.tracker._current_articles", lambda request, engine, user: ([a], "2026-12-26"))

    for role in ("meeting", "bom", "master", "plan"):
        filename = "m.xlsx" if role == "meeting" else role + ".xlsb"
        resp = api.post("/api/upload", headers=A, data={"role": role}, files={"file": (filename, b"x")})
        assert resp.status_code == 200
    job = api.post("/api/trims/refresh", headers=A).json()["job_id"]
    assert TrimsEngineService.for_user("alice").job(job).status == "completed"

    res = api.get("/api/trims/po-tracker", headers=A)
    assert res.status_code == 200
    body = res.json()
    assert body["as_of"] == "2026-12-26"
    assert body["articles"][0]["tracker"]["checks"]["wh"]["state"] == "breach"
    assert body["pos"][0]["po"] == "PO1"
    assert body["trim_stages"]["CUTTING KNIFE"] == "cutting"

    sync = api.post("/api/trims/tracker/sync", headers=A)
    assert sync.status_code == 200
    sb = sync.json()
    assert sb["open"] >= 1 and sb["breach"] >= 1
    assert any(r["key"] == "ART1|wh_short" for r in sb["history"])

    xlsx = api.get("/api/trims/tracker/history.xlsx", headers=A)
    assert xlsx.status_code == 200
    rows, _ = alert_history.load_history(xlsx.content)
    assert any(r["key"] == "ART1|wh_short" for r in rows)

    hist = api.get("/api/trims/tracker/history", headers=A)
    assert hist.status_code == 200 and len(hist.json()["history"]) == len(sb["history"])

    up = api.post(
        "/api/trims/tracker/history",
        headers=A,
        files={"file": ("ppc_po_alert_history.xlsx", xlsx.content)},
    )
    assert up.status_code == 200
    assert up.json()["rows"] == len(sb["history"])
