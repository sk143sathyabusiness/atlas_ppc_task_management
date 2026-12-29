import base64
import json

import httpx
import pytest
from fastapi import HTTPException

from app.services.persistence import (
    InMemoryRepository,
    SupabaseRepository,
    SupabaseRequestError,
    build_repository,
)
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


_BUCKET_PREFIX = '/storage/v1/object/atlas-source-snapshots/'


class _StorageState:
    def __init__(self):
        self.objects = {}
        self.rows = []
        self.requests = []

    def handle(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        path = request.url.path
        if path.startswith(_BUCKET_PREFIX):
            relative = path.removeprefix(_BUCKET_PREFIX)
            if request.method == 'POST':
                self.objects[relative] = request.content
                return httpx.Response(200, json={'Key': relative})
            if request.method == 'GET':
                if relative not in self.objects:
                    return httpx.Response(404, json={'error': 'not found'})
                return httpx.Response(200, content=self.objects[relative])
            if request.method == 'DELETE':
                self.objects.pop(relative, None)
                return httpx.Response(200, json={'message': 'deleted'})
        if path == '/rest/v1/atlas_source_snapshots':
            if request.method == 'GET':
                if request.url.params.get('select') == 'storage_path':
                    role = request.url.params.get('role', '').removeprefix('eq.')
                    matched = [r for r in self.rows if r['role'] == role]
                    return httpx.Response(200, json=[{'storage_path': r.get('storage_path')} for r in matched])
                return httpx.Response(200, json=list(self.rows))
            if request.method == 'POST':
                payload = json.loads(request.content)
                self.rows = [r for r in self.rows if (r['user_id'], r['role']) != (payload['user_id'], payload['role'])]
                self.rows.append(payload)
                return httpx.Response(201)
        return httpx.Response(500, json={'message': 'unexpected request'})


def _repo_with_state(state: _StorageState) -> tuple[SupabaseRepository, httpx.Client]:
    http = httpx.Client(transport=httpx.MockTransport(state.handle))
    return SupabaseRepository('https://db.test', 'service', http), http


def test_supabase_repository_stores_binary_in_storage_and_metadata_in_db():
    state = _StorageState()
    repo, http = _repo_with_state(state)
    with http:
        snap = SourceSnapshot('plan', 'upload', 'plan.xlsb', None, b'large-binary', None)
        repo.save('alice', snap)

    assert len(state.objects) == 1
    stored_path, stored_bytes = next(iter(state.objects.items()))
    assert stored_bytes == b'large-binary'
    assert stored_path.endswith('/plan/' + stored_path.rsplit('/', 1)[1])
    assert stored_path.endswith('.bin')
    assert state.rows == [{
        'user_id': 'alice',
        'role': 'plan',
        'source_kind': 'upload',
        'location': 'plan.xlsb',
        'last_synced': None,
        'last_error': None,
        'data': None,
        'storage_path': stored_path,
    }]


def test_supabase_repository_replaces_old_storage_object():
    state = _StorageState()
    state.objects['alice/plan/old.bin'] = b'old'
    state.rows.append({
        'user_id': 'alice', 'role': 'plan', 'source_kind': 'upload',
        'location': 'old.xlsb', 'last_synced': None, 'last_error': None,
        'data': None, 'storage_path': 'alice/plan/old.bin',
    })
    repo, http = _repo_with_state(state)
    with http:
        repo.save('alice', SourceSnapshot('plan', 'upload', 'new.xlsb', None, b'new', None))

    assert 'alice/plan/old.bin' not in state.objects
    assert list(state.objects.values()) == [b'new']
    assert state.rows[0]['storage_path'] != 'alice/plan/old.bin'


def test_supabase_repository_cleanup_deletes_object_after_metadata_failure():
    deleted = []
    metadata_attempts = 0

    def handle(request: httpx.Request) -> httpx.Response:
        nonlocal metadata_attempts
        if request.url.path.startswith('/storage/v1/object/'):
            if request.method == 'DELETE':
                deleted.append(request.url.path)
            return httpx.Response(200)
        if request.url.path == '/rest/v1/atlas_source_snapshots':
            if request.method == 'GET':
                return httpx.Response(200, json=[])
            metadata_attempts += 1
            return httpx.Response(500, json={'message': 'statement timeout'})
        return httpx.Response(500)

    with httpx.Client(transport=httpx.MockTransport(handle)) as http:
        repo = SupabaseRepository('https://db.test', 'service', http)
        with pytest.raises(SupabaseRequestError, match='statement timeout'):
            repo.save('alice', SourceSnapshot('plan', 'upload', 'plan.xlsb', None, b'data', None))
    assert metadata_attempts == 2
    assert len(deleted) == 1 and deleted[0].endswith('.bin')


def test_supabase_repository_retries_one_timeout():
    attempts = []
    objects = []

    def handle(request):
        attempts.append((request.method, request.url.path))
        if request.url.path.startswith('/storage/v1/object/') and request.method == 'POST':
            if len([a for a in attempts if a[0] == 'POST' and a[1].startswith('/storage/v1/object/')]) == 1:
                raise httpx.ReadTimeout("timed out", request=request)
            objects.append(request.content)
            return httpx.Response(200)
        if request.url.path == '/rest/v1/atlas_source_snapshots':
            if request.method == 'GET':
                return httpx.Response(200, json=[])
            return httpx.Response(201)
        return httpx.Response(500)

    with httpx.Client(transport=httpx.MockTransport(handle)) as http:
        repo = SupabaseRepository('https://db.test', 'service', http)
        snap = SourceSnapshot('plan', 'upload', 'plan.xlsb', None, b'data', None)
        repo.save('alice', snap)
    assert objects == [b'data']
    assert sum(1 for m, p in attempts if m == 'POST' and p.startswith('/storage/v1/object/')) == 2


def test_supabase_repository_loads_storage_object_and_legacy_row(capsys):
    state = _StorageState()
    state.objects['alice/plan/new.bin'] = b'from-storage'
    state.rows = [
        {'user_id': 'alice', 'role': 'plan', 'source_kind': 'upload', 'location': 'plan.xlsb',
         'last_synced': '2026-12-29T00:00:00+00:00', 'last_error': None, 'data': None,
         'storage_path': 'alice/plan/new.bin'},
        {'user_id': 'alice', 'role': 'master', 'source_kind': 'upload', 'location': 'master.xlsb',
         'last_synced': None, 'last_error': None, 'data': base64.b64encode(b'legacy').decode(), 'storage_path': None},
        {'user_id': 'alice', 'role': 'bom', 'source_kind': 'upload', 'location': 'missing.bin',
         'last_synced': None, 'last_error': None, 'data': None, 'storage_path': 'alice/bom/missing.bin'},
    ]
    repo, http = _repo_with_state(state)
    with http:
        snaps = repo.load_all('alice')
    by_role = {s.role: s for s in snaps}
    assert by_role['plan'].data == b'from-storage'
    assert by_role['master'].data == b'legacy'
    assert by_role['bom'].data is None
    assert 'could not load snapshot object' in capsys.readouterr().out


def test_supabase_repository_treats_storage_400_not_found_as_missing(capsys):
    def handle(request: httpx.Request) -> httpx.Response:
        if request.method == 'GET' and request.url.path.startswith('/storage/v1/object/'):
            return httpx.Response(400, json={
                'statusCode': '404', 'error': 'not_found',
                'message': 'Object not found', 'code': 'NoSuchKey',
            })
        if request.url.path == '/rest/v1/atlas_source_snapshots':
            return httpx.Response(200, json=[{
                'user_id': 'alice', 'role': 'plan', 'source_kind': 'upload',
                'location': 'plan.xlsb', 'last_synced': None, 'last_error': None,
                'data': None, 'storage_path': 'missing.bin',
            }])
        return httpx.Response(500)

    with httpx.Client(transport=httpx.MockTransport(handle)) as http:
        repo = SupabaseRepository('https://db.test', 'service', http)
        snaps = repo.load_all('alice')
    assert snaps[0].data is None
    assert 'could not load snapshot object' in capsys.readouterr().out


def test_supabase_repository_metadata_only_save_skips_storage():
    state = _StorageState()
    repo, http = _repo_with_state(state)
    with http:
        repo.save('alice', SourceSnapshot('plan', 'drive', 'link', None, None, 'error'))
    assert state.objects == {}
    assert state.rows[0]['storage_path'] is None
    assert state.rows[0]['data'] is None
    assert state.rows[0]['last_error'] == 'error'


def test_supabase_repository_hashes_user_id_in_object_path():
    import hashlib
    state = _StorageState()
    repo, http = _repo_with_state(state)
    with http:
        repo.save('team/alice', SourceSnapshot('plan', 'upload', 'plan.xlsb', None, b'data', None))
    expected_prefix = hashlib.sha256(b'team/alice').hexdigest()[:32]
    assert list(state.objects)[0].startswith(f'{expected_prefix}/plan/')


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
