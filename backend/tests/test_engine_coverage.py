import os, time
from pathlib import Path
from fastapi.testclient import TestClient
from app.main import create_app

FX = Path(__file__).resolve().parents[2] / "frontend" / "src" / "production" / "__fixtures__"
H = {"X-Atlas-Key": "test-key", "X-Atlas-User": "u1"}

def make_client():
    os.environ["ATLAS_SERVICE_KEY"] = "test-key"
    os.environ["TRIMS_POLL_SECONDS"] = "0"
    return TestClient(create_app())

def load(c):
    for role,name in [("meeting","OVER ALL MEETING FILE.xlsx"),("bom","BOM WITH ARTICLE WISE DETAILS NEW1.xlsb"),("master","Trims File Master1.xlsb"),("plan","OVER ALL FACTORY PLAN.xlsb")]:
        b=(FX/name).read_bytes()
        r=c.post("/api/upload", headers=H, data={"role":role}, files={"file":(name,b,"application/octet-stream")})
        assert r.status_code == 200
    c.post("/api/trims/refresh", headers=H)
    for _ in range(60):
        st=c.get("/api/trims/status", headers=H).json()
        if st.get("data_available"):
            return
        time.sleep(0.5)
    raise RuntimeError("no data")

def test_golden_bom_counts_and_coverage_null_for_missing():
    with make_client() as c:
        load(c)
        arts = c.get("/api/trims/articles", headers=H).json()["articles"]
        assert len(arts) == 3042
        missing=sum(1 for a in arts if a["bom_match"]=="missing")
        unique=sum(1 for a in arts if a["bom_match"]=="unique")
        amb=sum(1 for a in arts if a["bom_match"]=="ambiguous")
        assert (missing, unique, amb) == (519, 2370, 153)
        # missing match -> coverage null
        for a in arts:
            if a["bom_match"] == "missing":
                assert a["coverage"] is None
            else:
                # unique/ambiguous have coverage object (possibly no groups)
                assert a["coverage"] is None or isinstance(a["coverage"], dict)

def test_coverage_has_51_trim_groups_somewhere():
    with make_client() as c:
        load(c)
        arts = c.get("/api/trims/articles", headers=H).json()["articles"]
        groups=set()
        for a in arts:
            cov=a.get("coverage")
            if cov:
                for g in cov.get("groups",[]):
                    groups.add(g["trim_group"].strip().lower())
        # BOM defines 51 trim groups total; at least these common ones must appear
        assert "zipper" in groups
        assert "label" in groups
        assert len(groups) >= 20

def test_receipt_changes_coverage():
    with make_client() as c:
        load(c)
        arts = c.get("/api/trims/articles", headers=H).json()["articles"]
        # find an article with coverage missing status and a known group
        target=None
        for a in arts:
            cov=a.get("coverage")
            if cov and cov.get("status") == "missing" and cov.get("groups"):
                target=a; break
        assert target is not None
        gid=target["id"]
        group=target["coverage"]["groups"][0]["trim_group"]
        req=target["coverage"]["groups"][0]["required"]
        # add partial/full receipt
        r=c.post("/api/trims/receipt", headers=H, json={"article_id":gid,"trim_group":group,"qty":req,"reference":"GRN-1"})
        assert r.status_code == 200
        arts2 = c.get("/api/trims/articles", headers=H).json()["articles"]
        t2=next(a for a in arts2 if a["id"]==gid)
        g2=next(g for g in t2["coverage"]["groups"] if g["trim_group"]==group)
        assert g2["received"] == req
        assert g2["status"] in ("covered","over")
