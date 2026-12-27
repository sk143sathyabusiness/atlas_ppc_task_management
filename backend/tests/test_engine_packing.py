from app.engine.trims import articles


def _meeting_row(row_no, overrides=None, **o):
    base = {0:"15-12-2026",1:"RUNNING",5:"01-01-2027",10:"BUYER",11:"PO1",12:"D1",13:"DES",14:"PROD",15:"S",16:"RED",17:100,19:"ART1",20:"CUT",
            55:10,69:100,86:100,121:0,124:100,140:50,141:50,151:0,154:0,71:480,53:"20-12-2026",54:"21-12-2026"}
    base.update(o)
    if overrides: base.update(overrides)
    return (row_no, base)
def _bom_row(row_no, buyer="BUYER", order="PO1"):
    return (row_no,{4:buyer,6:order,7:"D1",8:"DES",9:"PROD",10:"S",11:"RED",12:100})
def _master_row(row_no, buyer="BUYER", order="PO1"):
    return (row_no,{6:buyer,7:order})
def _snapshot(rows=None):
    return (rows or [_meeting_row(3)], [(1,{}),(2,{15:"COMMIT DATE"}),_bom_row(10)], {"Master":[(1,{11:"COMMIT DATE"}),_master_row(20)]}, {})

def test_packing_fields_present():
    a = articles(_snapshot())[0]
    for k in ["packed","packed_target","goods_ready","shipped","packing_readiness"]:
        assert k in a
    assert a["packed"] == 50
    assert a["packed_target"] == 100
    assert a["goods_ready"] == 0
    assert a["shipped"] == 0

def test_packing_readiness_rules():
    # not started
    a = articles(_snapshot([_meeting_row(3, overrides={140:0,141:100,69:0,86:0,124:0})]))[0]
    assert a["packing_readiness"] == "not_started"
    # ready to pack
    a = articles(_snapshot([_meeting_row(3, overrides={140:0,141:100,69:100,86:100,124:100})]))[0]
    assert a["packing_readiness"] == "ready_to_pack"
    # in progress / short
    a = articles(_snapshot([_meeting_row(3, overrides={140:30,141:70,69:100,86:100,124:100})]))[0]
    assert a["packing_readiness"] == "short"
    # packed
    a = articles(_snapshot([_meeting_row(3, overrides={140:100,141:0,69:100,86:100,124:100})]))[0]
    assert a["packing_readiness"] == "packed"

def test_packing_golden_real_workbooks():
    from pathlib import Path
    from app.engine.trims import ingest
    base = Path(__file__).resolve().parents[2] / "frontend" / "src" / "production" / "__fixtures__"
    meeting = base / "OVER ALL MEETING FILE.xlsx"
    if not meeting.exists():
        return
    snap = ingest(meeting, base / "BOM WITH ARTICLE WISE DETAILS NEW1.xlsb", base / "Trims File Master1.xlsb", base / "OVER ALL FACTORY PLAN.xlsb")
    rows = articles(snap)
    assert len(rows) == 3042
    assert sum(1 for r in rows if (r.get("packed") or 0) > 0) == 476
    assert sum(1 for r in rows if (r.get('shipped') or 0) > 0) == 228
    assert sum(1 for r in rows if (r.get('goods_ready') or 0) > 0) == 0
    assert sum(1 for r in rows if r.get("packing_readiness") is not None) == 3042
