import httpx
import pytest
from fastapi import HTTPException

from app.services.persistence import InMemoryRepository, SupabaseRepository, build_repository
from app.core.config import Settings
from app.services.store import SourceSnapshot, SourceStore

def test_in_memory_repository_round_trips():
    repo = InMemoryRepository()
    snap = SourceSnapshot(role="meeting", source_kind="upload", location="meeting.xlsx",
                          last_synced=None, data=b"hello", last_error=None)
    repo.save('alice', snap)
    assert repo.load_all('alice')[0].role == "meeting"

class _BrokenRepository:
    def save(self, user_id, snapshot):
        pass

    def load_all(self, user_id):
        raise RuntimeError("boom")

def test_store_survives_repository_load_failure(capsys):
    store = SourceStore('alice', _BrokenRepository())
    assert store.get("meeting") is None
    assert set(store.statuses().keys()) == {"meeting", "bom", "master", "plan"}
    assert "boom" in capsys.readouterr().out

class _FailingSaveRepository:
    def save(self, user_id, snapshot):
        raise RuntimeError("table missing")

    def load_all(self, user_id):
        return []


def test_store_rolls_back_when_repository_save_fails(capsys):
    store = SourceStore('alice', _FailingSaveRepository())
    previous = SourceSnapshot('meeting', 'upload', 'old.xlsx', None, b'old', None)
    store._snapshots['meeting'] = previous
    new = SourceSnapshot('meeting', 'upload', 'new.xlsx', None, b'new', None)
    with pytest.raises(HTTPException) as exc_info:
        store.set_snapshot(new)
    assert exc_info.value.status_code == 503
    assert store.get('meeting') is previous
    assert 'table missing' in capsys.readouterr().out


def test_supabase_repository_retries_one_timeout():
    attempts = []

    def handle(request):
        attempts.append(request)
        if len(attempts) == 1:
            raise httpx.ReadTimeout("timed out", request=request)
        return httpx.Response(201)

    with httpx.Client(transport=httpx.MockTransport(handle)) as http:
        repo = SupabaseRepository('https://db.test', 'service', http)
        snap = SourceSnapshot('plan', 'upload', 'plan.xlsb', None, b'data', None)
        repo.save('alice', snap)
    assert len(attempts) == 2


def test_build_repository_uses_long_snapshot_timeout():
    repo = build_repository(Settings(
        frontend_origin='http://x', max_upload_bytes=1,
        supabase_url='https://db.test', supabase_key='service',
        google_api_key=None, ms_client_id=None, ms_client_secret=None, ms_tenant_id=None,
        poll_interval_seconds=300,
    ))
    assert isinstance(repo, SupabaseRepository)
    assert repo._http.timeout.read == 45.0
    assert repo._http.timeout.connect == 10.0


def test_build_repository_without_supabase_env_stays_in_memory(monkeypatch):
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_KEY", raising=False)
    repo = build_repository(Settings(frontend_origin="http://x", max_upload_bytes=1,
                                     supabase_url=None, supabase_key=None, google_api_key=None,
                                     ms_client_id=None, ms_client_secret=None, ms_tenant_id=None,
                                     poll_interval_seconds=300))
    assert isinstance(repo, InMemoryRepository)
