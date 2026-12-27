ROLES = ("meeting", "bom", "master", "plan")

def test_summary_with_no_documents_lists_all_missing(client):
    body = client.get("/api/agent/summary").json()
    assert body["documents_present"] == []
    assert set(body["missing"]) == set(ROLES)
    assert body["highlights"] == []
    assert body["totals"]["files"] == 0

def test_summary_with_one_document(client):
    response = client.post("/api/upload", data={"role": "meeting"},
                files={"file": ("meeting.xlsx", b"hello", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")})
    assert response.status_code == 200
    body = client.get("/api/agent/summary").json()
    assert body["documents_present"] == ["meeting"]
    assert "bom" in body["missing"]
    assert any("meeting" in h for h in body["highlights"])
    assert body["totals"]["files"] == 1

def test_summary_aggregates_all_documents(client):
    for role, filename in (("meeting", "meeting.xlsx"), ("bom", "bom.xlsb"), ("master", "master.xlsb"), ("plan", "plan.xlsb")):
        response = client.post("/api/upload", data={"role": role},
                    files={"file": (filename, b"data", "application/octet-stream")})
        assert response.status_code == 200
    body = client.get("/api/agent/summary").json()
    assert len(body["documents_present"]) == 4
    assert body["missing"] == []
    assert body["totals"]["files"] == 4
