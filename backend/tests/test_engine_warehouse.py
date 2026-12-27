from fastapi.testclient import TestClient

from app.engine.trims import articles
from app.main import create_app
from app.services.engine_service import TrimsEngineService

KEY = {"X-Atlas-Key": "test-secret"}
A = {**KEY, "X-Atlas-User": "alice"}


def _meeting_row(row_no, **overrides):
    base = {
        0: "15-12-2026",
        1: "RUNNING",
        5: "01-01-2027",
        10: "BUYER",
        11: "PO1",
        12: "D1",
        13: "DES",
        14: "PROD",
        15: "S",
        16: "RED",
        17: 100,
        19: "ART1",
        20: "CUT",
        22: "FAB-W",
        28: "FAB-AC",
        32: "FAB-AG",
        53: "02-01-2026",
        54: "03-01-2026",
        55: 0,
        71: 50,
        72: "FAB OK",
        140: 40,
    }
    base.update(overrides)
    return (row_no, base)


def _bom_row(row_no, buyer="BUYER", order="PO1"):
    return (row_no, {4: buyer, 6: order, 7: "D1", 8: "DES", 9: "PROD", 10: "S", 11: "RED", 12: 100})


def _master_row(row_no, buyer="BUYER", order="PO1"):
    return (row_no, {6: buyer, 7: order})


def _snapshot(meeting_rows=None, bom_rows=None, master_rows=None, plan=None):
    meeting_rows = meeting_rows or [_meeting_row(3)]
    bom = [(1, {}), (2, {15: "COMMIT DATE"})] + (bom_rows or [])
    masters = {"Master": [(1, {11: "COMMIT DATE"})] + (master_rows or [])}
    return (meeting_rows, bom, masters, plan or {})


def test_articles_carry_warehouse_fields():
    out = articles(_snapshot())
    a = out[0]
    assert a["wh_qty"] == 50
    assert a["wh_plan"] == 50
    assert a["wh_commit"] == "2026-01-02"
    assert a["wh_issue_date"] == "2026-01-03"
    assert a["issued"] == 0
    assert a["wh_fabric_refs"] == {"w": "FAB-W", "ac": "FAB-AC", "ag": "FAB-AG"}
    assert a["packed"] == 40
    assert a["fabric_status"] == "FAB OK"


def test_articles_discrepancy_missing_zero_shortfall_ok():
    def mk(wh_qty, packed):
        row = _meeting_row(3)
        row[1][71] = wh_qty
        row[1][140] = packed
        return articles(_snapshot([row]))[0]["discrepancy"]

    assert mk(None, 10) == {"kind": "missing", "shortfall_qty": 10}
    assert mk(0, 10) == {"kind": "zero", "shortfall_qty": 10}
    assert mk(5, 10) == {"kind": "shortfall", "shortfall_qty": 5}
    assert mk(10, 10) == {"kind": "ok", "shortfall_qty": None}
    assert mk(12, 10) == {"kind": "ok", "shortfall_qty": None}
    assert mk(10, 0) == {"kind": "ok", "shortfall_qty": None}
    assert mk(None, 0) == {"kind": "ok", "shortfall_qty": None}
    assert mk(None, None) == {"kind": "ok", "shortfall_qty": None}


def test_articles_discrepancy_uses_packed_not_ordered():
    # packed present but less than ordered; wh covers packed => ok
    row = _meeting_row(3)
    row[1][17] = 100
    row[1][71] = 40
    row[1][140] = 40
    out = articles(_snapshot([row]))[0]
    assert out["discrepancy"] == {"kind": "ok", "shortfall_qty": None}


def test_endpoint_articles_includes_warehouse_fields(monkeypatch):
    monkeypatch.setenv("ATLAS_SERVICE_KEY", "test-secret")
    app = create_app()
    with TestClient(app) as c:
        svc = TrimsEngineService(None)
        svc._snapshot = _snapshot()
        svc._version = ("v1", "v2", "v3", "v4")
        svc._as_of = __import__('datetime').date(2026, 12, 25)
        c.app.state.sessions.engines["alice"] = svc
        body = c.get("/api/trims/articles", headers=A).json()
    a = body["articles"][0]
    assert a["wh_commit"] == "2026-01-02"
    assert a["discrepancy"]["kind"] == "ok"
    assert a["packed"] == 40
