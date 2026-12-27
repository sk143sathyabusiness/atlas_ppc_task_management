def test_upload_xlsx_sets_source(client):
    response = client.post("/api/upload", data={"role": "meeting"},
                           files={"file": ("meeting.xlsx", b"fake-xlsx-bytes", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")})
    assert response.status_code == 200
    body = response.json()
    assert body["source_kind"] == "upload"
    assert body["has_document"] is True

def test_upload_invalid_role_is_422(client):
    response = client.post("/api/upload", data={"role": "nope"},
                           files={"file": ("plan.xlsx", b"a,b\n", "text/csv")})
    assert response.status_code == 422

def test_upload_unsupported_file_is_422(client):
    response = client.post("/api/upload", data={"role": "meeting"},
                           files={"file": ("plan.txt", b"hello", "text/plain")})
    assert response.status_code == 422

def test_upload_oversized_is_413(client):
    big = b"a" * (25 * 1024 * 1024 + 1)
    response = client.post("/api/upload", data={"role": "meeting"},
                           files={"file": ("big.xlsx", big, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")})
    assert response.status_code == 413

def test_status_lists_all_four_roles(client):
    body = client.get("/api/sources/status").json()
    assert set(body.keys()) == {"meeting", "bom", "master", "plan"}

def test_store_clear_empties_state(client):
    from app.services.store import SourceStore
    client.post('/api/upload', data={'role': 'plan'}, files={'file': ('plan.xlsb', b'data')})
    store = SourceStore.for_user('test-user')
    assert store.get('plan') is not None
    assert store.clear() is None
    assert store.get("plan") is None
