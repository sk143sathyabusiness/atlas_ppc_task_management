from fastapi.testclient import TestClient

from app.main import create_app
from app.services.persistence import InMemoryRepository

STATIC = {"X-Atlas-Key": "test-secret", "X-Atlas-User": "static-user"}


class FakeResponse:
    def __init__(self, status_code: int, payload):
        self.status_code = status_code
        self._payload = payload

    def json(self):
        if self._payload is None:
            raise ValueError("not json")
        return self._payload


class FakeAsyncClient:
    calls: list[tuple[str, dict]] = []
    next_response = FakeResponse(200, {"id": "user-1"})

    def __init__(self, *args, **kwargs):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False

    async def get(self, url, headers=None):
        FakeAsyncClient.calls.append((url, headers or {}))
        return FakeAsyncClient.next_response


def make_client(monkeypatch, response):
    FakeAsyncClient.calls = []
    FakeAsyncClient.next_response = response
    monkeypatch.setenv("ATLAS_SERVICE_KEY", "test-secret")
    monkeypatch.setenv("SUPABASE_URL", "https://project.supabase.co")
    monkeypatch.setenv("SUPABASE_KEY", "service-key")
    monkeypatch.setattr("app.api.deps.httpx.AsyncClient", FakeAsyncClient)
    monkeypatch.setattr("app.main.build_repository", lambda settings: InMemoryRepository())
    return TestClient(create_app())


def test_bearer_token_resolves_user_through_supabase_auth(monkeypatch):
    with make_client(monkeypatch, FakeResponse(200, {"id": "user-1"})) as client:
        res = client.post(
            "/api/upload",
            headers={"Authorization": "Bearer access-token-1"},
            data={"role": "meeting"},
            files={"file": ("private.xlsx", b"secret")},
        )
        assert res.status_code == 200
        assert res.json()["location"] == "private.xlsx"

        url, headers = FakeAsyncClient.calls[0]
        assert url == "https://project.supabase.co/auth/v1/user"
        assert headers["Authorization"] == "Bearer access-token-1"
        assert headers["apikey"] == "service-key"


def test_bearer_users_are_isolated(monkeypatch):
    with make_client(monkeypatch, FakeResponse(200, {"id": "user-1"})) as client:
        client.post(
            "/api/upload",
            headers={"Authorization": "Bearer access-token-1"},
            data={"role": "meeting"},
            files={"file": ("private.xlsx", b"secret")},
        )
        FakeAsyncClient.next_response = FakeResponse(200, {"id": "user-2"})
        other = client.get("/api/sources/status", headers={"Authorization": "Bearer access-token-2"})
        assert other.status_code == 200
        assert other.json()["meeting"]["location"] is None


def test_invalid_bearer_is_rejected_even_with_static_key(monkeypatch):
    with make_client(monkeypatch, FakeResponse(401, {"msg": "invalid token"})) as client:
        headers = {**STATIC, "Authorization": "Bearer forged-token"}
        assert client.get("/api/sources/status", headers=headers).status_code == 401


def test_bearer_without_supabase_config_fails_closed(monkeypatch):
    monkeypatch.setenv("ATLAS_SERVICE_KEY", "test-secret")
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_KEY", raising=False)
    with TestClient(create_app()) as client:
        res = client.get("/api/sources/status", headers={"Authorization": "Bearer access-token-1"})
        assert res.status_code == 401


def test_unsigned_service_jwt_is_not_trusted_by_backend(monkeypatch):
    # A forged JWT-looking token must still be verified by Supabase Auth.
    with make_client(monkeypatch, FakeResponse(401, None)) as client:
        token = "eyJhbGciOiJub25lIn0.eyJzdWIiOiJhZG1pbiJ9."
        res = client.get("/api/sources/status", headers={"Authorization": f"Bearer {token}"})
        assert res.status_code == 401


def test_tracker_routes_use_the_verified_user_dependency(monkeypatch):
    with make_client(monkeypatch, FakeResponse(200, {"id": "user-1"})) as client:
        headers = {"Authorization": "Bearer access-token-1"}
        assert client.get("/api/trims/po-tracker", headers=headers).status_code == 200
        assert client.get("/api/trims/tracker/history", headers=headers).status_code == 200
        assert client.get("/api/trims/articles", headers=headers).status_code == 200
        assert FakeAsyncClient.calls, "Supabase Auth should have been called"
