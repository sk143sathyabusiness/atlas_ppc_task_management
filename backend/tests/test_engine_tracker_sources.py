from collections import Counter
from pathlib import Path

import pytest

from app.engine.tracker import enrich, po_rollup
from app.engine.trims import articles, ingest


TODAY = "2026-12-26"
LINE = {1: "RUNNING", 10: "Shop A", 11: 123, 12: "D1", 17: 10, 71: 0}
BOM = {4: "SHOP A", 6: "123", 7: "D1", 12: 10, 22: "YES"}
MASTER = {6: "SHOP A", 7: "123", 15: "ALL RECEIVED", 16: "pending."}
HEADER = {15: "SEWING TRIMS STATUS.", 16: "PACKING TRIMS STATUS. WD STORE"}
LEGACY_ID = "D1|||||10"


def plan_sheet(*lines):
    return [(1, {}), (2, {0: "Date", 3: "Buyer", 4: "Order"})] + [
        (i, {0: day, 3: buyer, 4: order, 6: 500})
        for i, (day, buyer, order) in enumerate(lines, 3)
    ]


def test_plan_is_a_date_range_by_normalized_buyer_and_order_not_a_quantity_join():
    plan = {"Line": plan_sheet(
        ("2027-01-04", "shop  a", " 123 "), ("31-12-2026", " SHOP A ", 123.0),
        ("2027-01-04", "shop a", 123), ("2027-02-01", "Shop B", 123),
        ("2026-12-01", "Shop A", "0123"), ("invalid", "Shop C", 123),
    )}
    meeting = [(3, LINE), (4, {**LINE, 12: "D2"}), (5, {**LINE, 10: "Shop C"})]
    rows = articles((meeting, [], {}, plan), as_of=TODAY)
    assert len(rows) == 3
    assert sum(r["ordered"] for r in rows) == 30
    assert Counter((r["plan_match"], r["plan_start"], r["plan_end"]) for r in rows) == {
        ("matched", "2026-12-31", "2027-01-04"): 2, ("missing", None, None): 1,
    }


def test_superseded_plan_block_is_not_an_active_match():
    plan = {"A4": plan_sheet((TODAY, "Shop A", 123)), "A4 NEW": plan_sheet((TODAY, "Shop B", 123))}
    row, = articles(([(3, LINE)], [], {}, plan), as_of=TODAY)
    assert row["plan_match"] == "missing"


@pytest.mark.parametrize("header,records,expected", [
    (HEADER, [MASTER], {"sewing": "received", "packing": "missing"}),
    (HEADER, [MASTER, MASTER], None),
    ({15: "OTHER", 16: "OTHER"}, [MASTER], {"sewing": "unknown", "packing": "unknown"}),
])
def test_master_status_requires_unique_match_and_verified_columns_and_never_covers(header, records, expected):
    masters = {"Master": [(1, header), *enumerate(records, 2)]}
    row, = articles(([(3, LINE)], [(1, {22: "Thread"}), (2, {}), (3, BOM)], masters, {}), as_of=TODAY)
    assert row["master_status"] == expected
    assert row["coverage"]["status"] == "missing"


def test_ambiguous_bom_does_not_turn_receipts_into_cover():
    snapshot = ([(3, LINE)], [(1, {22: "Thread"}), (2, {}), (3, BOM), (4, BOM)], {}, {})
    receipts = {LEGACY_ID: [{"trim_group": "Thread", "qty": 10}]}
    row, = articles(snapshot, receipts, as_of=TODAY)
    assert row["bom_match"] == "ambiguous"
    assert row["coverage"] is None
    unique, = articles((snapshot[0], snapshot[1][:-1], {}, {}), receipts, as_of=TODAY)
    assert unique["coverage"]["status"] == "covered"


def test_alert_identity_scopes_legacy_id_by_buyer_and_po_even_for_mixed_excel_types():
    meeting = [(3, LINE), (4, {**LINE, 10: "Shop B"}), (5, {**LINE, 11: "PO2"})]
    rows = articles((meeting, [], {}, {}), as_of=TODAY)
    assert {r["id"] for r in rows} == {LEGACY_ID}
    pos = po_rollup(enrich(rows, TODAY))
    assert len(pos) == 3
    assert len({r["tracker_key"] for r in rows}) == 3
    assert len({al["key"] for p in pos for al in p["alerts"] if al["alert"] == "wh_short"}) == 3
    same, = articles(([(9, {**LINE, 10: "SHOP  A", 11: "123"})], [], {}, {}), as_of=TODAY)
    assert same["tracker_key"] == rows[0]["tracker_key"]


def test_real_four_workbooks_keep_meeting_totals_and_close_shipped_alerts():
    base = Path(__file__).resolve().parents[2] / "frontend/src/production/__fixtures__"
    files = [base / n for n in ("OVER ALL MEETING FILE.xlsx", "BOM WITH ARTICLE WISE DETAILS NEW1.xlsb",
                                "Trims File Master1.xlsb", "OVER ALL FACTORY PLAN.xlsb")]
    if not all(f.exists() for f in files):
        pytest.skip("Local PPC fixtures not installed")
    snapshot = ingest(*files)
    rows = enrich(articles(snapshot, as_of=TODAY), TODAY)
    pos = po_rollup(rows)
    assert len(rows) == 3042 and len(pos) == 498
    for field, index in (("ordered", 17), ("cutting", 69), ("sewing", 86), ("packed", 140), ("shipped", 151)):
        assert sum(p[field] for p in pos) == pytest.approx(sum(r[index] or 0 for _, r in snapshot[0]))
    assert Counter(r["plan_match"] for r in rows) == {"matched": 1516, "missing": 1526}
    assert sum(bool(r["master_status"]) for r in rows) == 2920
    assert sum(r["coverage"] is not None for r in rows) == 2370
    shipped = [r for r in rows if r["ageing"]["shipped"]]
    assert len(shipped) == 31
    assert not any(r["tracker"]["alerts"] for r in shipped)
