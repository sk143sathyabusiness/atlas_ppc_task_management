import os

import pytest

os.environ.pop("SUPABASE_URL", None)
os.environ.pop("SUPABASE_KEY", None)


@pytest.fixture(autouse=True)
def _no_supabase_env(monkeypatch):
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_KEY", raising=False)


@pytest.fixture
def client(monkeypatch):
    from fastapi.testclient import TestClient
    from app.main import create_app

    monkeypatch.setenv("ATLAS_SERVICE_KEY", "test-secret")
    headers = {"X-Atlas-Key": "test-secret", "X-Atlas-User": "test-user"}
    with TestClient(create_app(), headers=headers) as authenticated:
        yield authenticated
