import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app.main import create_app
from app.services.engine_service import TrimsEngineService
from app.services.persistence import InMemoryRepository, SupabaseRepository
from app.services.store import SourceSnapshot, SourceStore

KEY = {"X-Atlas-Key": "test-secret"}
A = {**KEY, "X-Atlas-User": "alice"}
B = {**KEY, "X-Atlas-User": "bob"}


@pytest.fixture
def api(monkeypatch):
    monkeypatch.setenv("ATLAS_SERVICE_KEY", "test-secret")
    with TestClient(create_app()) as client:
        yield client


@pytest.mark.parametrize('method,path', [
    ('POST', 'upload'), ('GET', 'agent/summary'), ('GET', 'sources/status'),
    ('POST', 'sources/drive'), ('POST', 'sources/onedrive'), ('POST', 'sources/refresh'),
    ('POST', 'trims/refresh'), ('GET', 'trims/status'), ('GET', 'trims/summary'),
    ('GET', 'trims/rows'), ('GET', 'trims/detail/1'), ('GET', 'trims/export'),
    ('GET', 'trims/articles'),
])
def test_all_sensitive_routes_require_atlas_headers(api, method, path):
    url = '/api/' + path
    assert api.request(method, url).status_code == 401
    assert api.request(method, url, headers=KEY).status_code == 400


@pytest.mark.parametrize('headers,status', [
    ({'X-Atlas-User': 'alice'}, 401), ({**A, 'X-Atlas-Key': 'wrong'}, 401),
    (KEY, 400), ({**KEY, 'X-Atlas-User': '  '}, 400),
    ([*A.items(), ('X-Atlas-User', 'bob')], 400),
])
def test_upload_rejects_invalid_credentials(api, headers, status):
    response = api.post('/api/upload', headers=headers, data={'role': 'meeting'},
                        files={'file': ('private.xlsx', b'secret')})
    assert response.status_code == status
    assert not api.get('/api/sources/status', headers=A).json()['meeting']['has_document']


def test_no_config_fails_closed(monkeypatch):
    monkeypatch.delenv('ATLAS_SERVICE_KEY', raising=False)
    with TestClient(create_app()) as client:
        assert client.get('/api/sources/status', headers=A).status_code == 401
        assert client.get('/api/health').status_code == 200


def test_user_sources_and_agent_are_private(api):
    assert api.post('/api/upload', headers=A, data={'role': 'meeting'},
                    files={'file': ('private.xlsx', b'alice')}).status_code == 200
    assert api.get('/api/sources/status', headers=B).json()['meeting']['location'] is None
    assert api.get('/api/agent/summary', headers=B).json()['documents_present'] == []
    assert api.get('/api/sources/status', headers=A).json()['meeting']['location'] == 'private.xlsx'


def test_private_responses_are_not_cacheable(api):
    for path in ('sources/status', 'agent/summary', 'trims/status', 'trims/export'):
        response = api.get('/api/' + path, headers=A)
        assert 'no-store' in response.headers.get('cache-control', '')


def test_background_report_and_job_are_private(api, monkeypatch):
    monkeypatch.setattr('app.services.engine_service.ingest', lambda *inputs: inputs[0])
    monkeypatch.setattr('app.services.engine_service.report', lambda data, **kw: {
        'rows': [{'id': 1, 'owner': data.decode()}], 'summary': [{'week': 0}]})
    for role in ('meeting', 'bom', 'master', 'plan'):
        filename = 'm.xlsx' if role == 'meeting' else role + '.xlsb'
        assert api.post('/api/upload', headers=A, data={'role': role},
                        files={'file': (filename, b'alice')}).status_code == 200
    job = api.post('/api/trims/refresh', headers=A).json()['job_id']
    assert api.get('/api/trims/status', headers=A).json()['data_available']
    assert not api.get('/api/trims/status', headers=B).json()['data_available']
    assert api.get('/api/trims/detail/1', headers=A).json()['owner'] == 'alice'
    for path in ('rows', 'summary', 'detail/1', 'export'):
        assert api.get('/api/trims/' + path, headers=B).status_code == 404
    assert TrimsEngineService.for_user('alice').job(job).status == 'completed'
    assert TrimsEngineService.for_user('bob').job(job) is None


def test_reloading_same_role_keeps_both_owners():
    repo = InMemoryRepository()
    SourceStore.configure(repo)
    for owner in ('alice', 'bob'):
        SourceStore.for_user(owner).set_snapshot(
            SourceSnapshot('meeting', 'upload', owner, None, owner.encode(), None))
    SourceStore.configure(repo)
    for owner in ('alice', 'bob'):
        assert SourceStore.for_user(owner).get('meeting').data == owner.encode()


def test_supabase_scopes_conflicts_queries_and_returned_rows():
    rows = []
    objects = {}

    def handle(request):
        if request.url.path.startswith('/storage/v1/object/'):
            path = request.url.path
            if request.method == 'POST':
                objects[path] = request.content
                return httpx.Response(200)
            assert request.method == 'GET'
            return httpx.Response(200, content=objects[path])
        if request.method == 'POST':
            assert request.url.params['on_conflict'] == 'user_id,role'
            payload = json.loads(request.content)
            assert payload['user_id'] == 'alice'
            assert payload['data'] is None
            assert '/meeting/' in payload['storage_path'] and payload['storage_path'].endswith('.bin')
            rows.append(payload)
            return httpx.Response(201)
        assert request.url.params['user_id'] == 'eq.alice'
        if request.url.params.get('select') == 'storage_path':
            return httpx.Response(200, json=[])
        return httpx.Response(200, json=[*rows, {**rows[0], 'user_id': 'bob'}, {'role': 'plan'}])

    with httpx.Client(transport=httpx.MockTransport(handle)) as http:
        repo = SupabaseRepository('https://db.test', 'service', http)
        snap = SourceSnapshot('meeting', 'upload', 'private.xlsx', None, b'private', None)
        repo.save('alice', snap)
        assert repo.load_all('alice') == [snap]
