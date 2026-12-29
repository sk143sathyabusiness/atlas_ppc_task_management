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

class _FailingSaveRepository:
    def save(self, user_id, snapshot):
        raise RuntimeError("table missing")

    def load_all(self, user_id):
        return []


def test_upload_repository_failure_returns_cors_safe_503(client):
    from app.services.store import SessionRegistry, SourceStore

    client.app.state.sessions = SessionRegistry(_FailingSaveRepository())
    response = client.post(
        "/api/upload",
        headers={"Origin": "http://localhost:5173"},
        data={"role": "plan"},
        files={"file": ("plan.xlsb", b"data")},
    )
    assert response.status_code == 503
    assert response.json()["detail"] == "Could not save the uploaded source. Please try again."
    assert response.headers.get("access-control-allow-origin") == "http://localhost:5173"
    assert SourceStore.for_user("test-user", client.app.state.sessions).get("plan") is None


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
