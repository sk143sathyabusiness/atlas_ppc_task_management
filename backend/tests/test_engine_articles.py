import pytest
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
        55: 10,
        71: 480,
        79: "20-12-2026",
    }
    base.update(overrides)
    return (row_no, base)


def _bom_row(row_no, buyer="BUYER", order="PO1", design_no="D1", design="DES", product="PROD", size="S", colour="RED", ordered=100):
    return (
        row_no,
        {4: buyer, 6: order, 7: design_no, 8: design, 9: product, 10: size, 11: colour, 12: ordered},
    )


def _master_row(row_no, buyer="BUYER", order="PO1"):
    return (row_no, {6: buyer, 7: order})


def _snapshot(meeting_rows=None, bom_rows=None, master_rows=None, plan=None):
    meeting_rows = meeting_rows or [_meeting_row(3)]
    bom = [(1, {}), (2, {15: "COMMIT DATE"})] + (bom_rows or [])
    masters = {"Master": [(1, {11: "COMMIT DATE"})] + (master_rows or [])}
    return (meeting_rows, bom, masters, plan or {})


def test_articles_returns_one_row_per_running_meeting_article():
    r1 = _meeting_row(3)
    r1[1][11] = "PO1"
    r2 = _meeting_row(4)
    r2[1][1] = "CLOSED"
    r2[1][11] = "PO2"
    r3 = _meeting_row(5)
    r3[1][11] = "PO3"
    snap = _snapshot(meeting_rows=[r1, r2, r3])
    rows = articles(snap)
    assert [r["po"] for r in rows] == ["PO1", "PO3"]


def test_plan_less_pp_date_rows_survive():
    row = _meeting_row(3)
    row[1][0] = None
    snap = _snapshot(meeting_rows=[row])
    rows = articles(snap)
    assert len(rows) == 1
    assert rows[0]["pp"] is None


def test_dec_2025_pp_articles_appear():
    row = _meeting_row(3)
    row[1][0] = "15-12-2025"
    snap = _snapshot(meeting_rows=[row])
    rows = articles(snap)
    assert len(rows) == 1
    assert rows[0]["pp"] == "2025-12-15"


def test_each_article_carries_bom_match_and_master_match():
    miss = _meeting_row(3)
    miss[1][11] = "POMISS"
    miss[1][12] = "DM"
    one = _meeting_row(4)
    one[1][11] = "POONE"
    one[1][12] = "D1"
    amb = _meeting_row(5)
    amb[1][11] = "POAMB"
    amb[1][12] = "DA"
    snap = _snapshot(
        meeting_rows=[miss, one, amb],
        bom_rows=[
            _bom_row(10, order="POONE", design_no="D1"),
            _bom_row(11, order="POAMB", design_no="DA"),
            _bom_row(12, order="POAMB", design_no="DA"),
            _bom_row(13, order="POAMB", design_no="DA"),
        ],
        master_rows=[
            _master_row(10, order="POONE"),
            _master_row(11, order="POMISS"),
            _master_row(12, order="POMISS"),
        ],
    )
    rows = {r["po"]: r for r in articles(snap)}
    assert rows["POMISS"]["bom_match"] == "missing"
    assert rows["POMISS"]["bom_rows"] == 0
    assert rows["POMISS"]["master_match"] == "missing"
    assert "article_bom_review" in rows["POMISS"]["warnings"]
    assert "check_master_match" in rows["POMISS"]["warnings"]

    assert rows["POONE"]["bom_match"] == "unique"
    assert rows["POONE"]["bom_rows"] == 1
    assert rows["POONE"]["master_match"] == "unique"
    assert "article_bom_review" not in rows["POONE"]["warnings"]
    assert "check_master_match" not in rows["POONE"]["warnings"]

    assert rows["POAMB"]["bom_match"] == "ambiguous"
    assert rows["POAMB"]["bom_rows"] == 3
    assert isinstance(rows["POAMB"]["bom_rows"], int)
    assert "article_bom_review" in rows["POAMB"]["warnings"]


def test_each_article_carries_monday_week_and_month_for_pp_and_ex():
    row = _meeting_row(3)
    row[1][0] = "15-12-2026"  # Tuesday -> Monday 2026-12-14
    row[1][5] = "02-01-2027"  # Saturday -> Monday 2026-12-28, month 2026-12
    snap = _snapshot(meeting_rows=[row])
    a = articles(snap)[0]
    assert a["pp"] == "2026-12-15"
    assert a["pp_week"] == "2026-12-14"
    assert a["pp_month"] == "2026-12"
    assert a["ex"] == "2027-01-02"
    assert a["ex_week"] == "2026-12-28"
    assert a["ex_month"] == "2026-12"


def test_missing_dates_have_no_week_or_month():
    row = _meeting_row(3)
    row[1][0] = None
    row[1][5] = None
    snap = _snapshot(meeting_rows=[row])
    a = articles(snap)[0]
    assert a["pp_week"] is None and a["pp_month"] is None
    assert a["ex_week"] is None and a["ex_month"] is None


def test_article_id_is_stable_across_calls():
    snap = _snapshot()
    a1 = articles(snap)
    a2 = articles(snap)
    assert [r["id"] for r in a1] == [r["id"] for r in a2]
    assert a1[0]["id"] == a2[0]["id"]


def test_duplicate_meeting_identity_produces_duplicate_meeting_article_warning_not_a_crash():
    row = _meeting_row(3)
    dup = _meeting_row(4)
    snap = _snapshot(meeting_rows=[row, dup], bom_rows=[_bom_row(10)], master_rows=[_master_row(10)])
    rows = articles(snap)
    assert len(rows) == 2
    assert all("duplicate_meeting_article" in r["warnings"] for r in rows)


@pytest.fixture
def api(monkeypatch):
    monkeypatch.setenv("ATLAS_SERVICE_KEY", "test-secret")
    with TestClient(create_app()) as client:
        yield client


def test_trims_articles_endpoint(api, monkeypatch):
    snap = _snapshot()
    monkeypatch.setattr("app.services.engine_service.ingest", lambda *args: snap)
    monkeypatch.setattr("app.services.engine_service.report", lambda data, **kw: {"rows": [], "summary": []})

    assert api.get("/api/trims/articles").status_code == 401
    assert api.get("/api/trims/articles", headers=KEY).status_code == 400

    empty = api.get("/api/trims/articles", headers=A)
    assert empty.status_code == 200
    assert empty.json() == {"articles": [], "as_of": None, "version": None}

    for role in ("meeting", "bom", "master", "plan"):
        filename = "m.xlsx" if role == "meeting" else role + ".xlsb"
        resp = api.post(
            "/api/upload",
            headers=A,
            data={"role": role},
            files={"file": (filename, b"alice")},
        )
        assert resp.status_code == 200

    job = api.post("/api/trims/refresh", headers=A).json()["job_id"]
    assert TrimsEngineService.for_user("alice").job(job).status == "completed"

    res = api.get("/api/trims/articles", headers=A)
    assert res.status_code == 200
    body = res.json()
    assert set(body.keys()) == {"articles", "as_of", "version"}
    assert isinstance(body["articles"], list)
    assert len(body["articles"]) == 1
    assert body["articles"][0]["po"] == "PO1"
    assert isinstance(body["as_of"], str)
    assert body["version"] is not None
