
from fastapi.testclient import TestClient

from app.engine.trims import articles
from app.main import create_app
from app.services.engine_service import TrimsEngineService

KEY = {"X-Atlas-Key": "test-secret"}
A = {**KEY, "X-Atlas-User": "alice"}


def _meeting_row(row_no, **overrides):
    base = {
        0: "15-12-2026", 1: "RUNNING", 5: "01-01-2027", 10: "BUYER", 11: "PO1", 12: "D1", 13: "DES", 14: "PROD", 15: "S", 16: "RED", 17: 100,
        19: "ART1", 20: "CUT", 55: 0, 69: 50, 70: 50, 71: 50, 86: 20, 87: 80, 121: 10, 124: 5, 125: 95, 140: 0,
    }
    base.update(overrides)
    return (row_no, base)


def _snapshot(meeting_rows=None):
    meeting_rows = meeting_rows or [_meeting_row(3)]
    bom = [(1, {}), (2, {15: "COMMIT DATE"})]
    masters = {"Master": [(1, {11: "COMMIT DATE"})]}
    return (meeting_rows, bom, masters, {})


def test_articles_carry_stage_fields_and_status():
    row = _meeting_row(3)
    row[1][69] = 100
    row[1][86] = 40
    row[1][124] = 0
    row[1][17] = 100
    a = articles(_snapshot([row]))[0]
    assert a["cutting"] == 100
    assert a["sewing"] == 40
    assert a["checking"] == 0
    assert a["stages"]["cutting"]["status"] == "complete"
    assert a["stages"]["sewing"]["status"] == "in_progress"
    assert a["stages"]["checking"]["status"] == "not_started"


def test_missing_stage_cells_are_not_started():
    row = _meeting_row(3)
    row[1][69] = None
    row[1][86] = None
    row[1][124] = None
    a = articles(_snapshot([row]))[0]
    assert a["stages"]["cutting"]["status"] == "not_started"
    assert a["stages"]["sewing"]["status"] == "not_started"
    assert a["stages"]["checking"]["status"] == "not_started"


def test_endpoint_articles_includes_stages(monkeypatch):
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
    assert "stages" in a
    assert a["stages"]["cutting"]["qty"] == 50
