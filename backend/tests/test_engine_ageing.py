from app.engine.trims import articles, age_bucket


def _meeting_row(row_no, **o):
    base = {0:"15-12-2026",1:"RUNNING",5:"01-01-2027",10:"BUYER",11:"PO1",12:"D1",13:"DES",14:"PROD",15:"S",16:"RED",17:100,19:"ART1",20:"CUT",
            55:10,69:100,86:100,121:0,124:100,140:50,141:50,151:0,154:0,71:480,53:"20-12-2026",54:"21-12-2026"}
    base.update(o)
    return (row_no, base)
def _bom_row(row_no, buyer="BUYER", order="PO1"):
    return (row_no,{4:buyer,6:order,7:"D1",8:"DES",9:"PROD",10:"S",11:"RED",12:100})
def _master_row(row_no, buyer="BUYER", order="PO1"):
    return (row_no,{6:buyer,7:order})
def _snapshot(rows=None):
    return (rows or [_meeting_row(3)], [(1,{}),(2,{15:"COMMIT DATE"}),_bom_row(10)], {"Master":[(1,{11:"COMMIT DATE"}),_master_row(20)]}, {})

def test_age_bucket_boundaries():
    assert age_bucket(0) == "0-7"
    assert age_bucket(7) == "0-7"
    assert age_bucket(8) == "8-14"
    assert age_bucket(15) == "15-30"
    assert age_bucket(31) == "31+"
    assert age_bucket(-1) == "0-7"
    assert age_bucket(None) == "missing_pp"

def test_articles_carry_ageing():
    row = _meeting_row(3)
    row[1][0] = "20-12-2026"
    rows = articles(_snapshot([row]), as_of="2026-12-25")
    a = rows[0]
    assert a["ageing"]["days"] == 5
    assert a["ageing"]["bucket"] == "0-7"
    assert "ex_days" in a["ageing"]
    assert "ex_overdue" in a["ageing"]
    assert "shipped" in a["ageing"]
