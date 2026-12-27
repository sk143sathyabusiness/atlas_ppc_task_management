from app.services.persistence import InMemoryRepository, build_repository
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

def test_build_repository_without_supabase_env_stays_in_memory(monkeypatch):
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_KEY", raising=False)
    repo = build_repository(Settings(frontend_origin="http://x", max_upload_bytes=1,
                                     supabase_url=None, supabase_key=None, google_api_key=None,
                                     ms_client_id=None, ms_client_secret=None, ms_tenant_id=None,
                                     poll_interval_seconds=300))
    assert isinstance(repo, InMemoryRepository)
