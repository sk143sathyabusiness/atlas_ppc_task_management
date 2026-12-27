import os
from fastapi.testclient import TestClient
from app.main import create_app

def client():
    os.environ["ATLAS_SERVICE_KEY"] = "test-key"
    os.environ["TRIMS_POLL_SECONDS"] = "0"
    return TestClient(create_app())

H = {"X-Atlas-Key": "test-key", "X-Atlas-User": "u1"}
H2 = {"X-Atlas-Key": "test-key", "X-Atlas-User": "u2"}


def test_receipt_requires_auth():
    with client() as c:
        r = c.post("/api/trims/receipt", json={"article_id":"a","trim_group":"zipper","qty":1})
        assert r.status_code == 401


def test_add_and_list_receipt():
    with client() as c:
        r = c.post("/api/trims/receipt", headers=H, json={"article_id":"a1","trim_group":"Zipper","qty":50,"reference":"GRN-1"})
        assert r.status_code == 200
        body = r.json()["receipt"]
        assert body["article_id"] == "a1"
        assert body["trim_group"] == "Zipper"
        assert body["qty"] == 50
        assert body["reference"] == "GRN-1"
        assert body["entered_by"] == "u1"
        assert body["confirmed"] is False
        lst = c.get("/api/trims/receipts", headers=H).json()["receipts"]
        assert len(lst) == 1


def test_receipt_idempotent_same_key_updates():
    with client() as c:
        c.post("/api/trims/receipt", headers=H, json={"article_id":"a1","trim_group":"Zipper","qty":50,"reference":"GRN-1"})
        c.post("/api/trims/receipt", headers=H, json={"article_id":"a1","trim_group":"zipper","qty":80,"reference":"grn-1"})
        lst = c.get("/api/trims/receipts", headers=H).json()["receipts"]
        assert len(lst) == 1
        assert lst[0]["qty"] == 80


def test_receipts_isolated_per_user():
    with client() as c:
        c.post("/api/trims/receipt", headers=H, json={"article_id":"a1","trim_group":"Zipper","qty":50,"reference":"GRN-1"})
        lst2 = c.get("/api/trims/receipts", headers=H2).json()["receipts"]
        assert lst2 == []


def test_confirm_receipt():
    with client() as c:
        c.post("/api/trims/receipt", headers=H, json={"article_id":"a1","trim_group":"Zipper","qty":50,"reference":"GRN-1"})
        r = c.post("/api/trims/receipt/confirm", headers=H, json={"article_id":"a1","trim_group":"zipper","reference":"GRN-1"})
        assert r.status_code == 200
        rec = r.json()["receipt"]
        assert rec["confirmed"] is True
        assert rec["confirmed_by"] == "u1"


def test_confirm_missing_returns_404():
    with client() as c:
        r = c.post("/api/trims/receipt/confirm", headers=H, json={"article_id":"a1","trim_group":"zipper","reference":"GRN-1"})
        assert r.status_code == 404


def test_missing_fields_422():
    with client() as c:
        r = c.post("/api/trims/receipt", headers=H, json={"article_id":"","trim_group":"Zipper","qty":1})
        assert r.status_code == 422
