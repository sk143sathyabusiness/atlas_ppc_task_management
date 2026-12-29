import datetime as dt
from io import BytesIO

import pytest
from openpyxl import Workbook, load_workbook

from app.engine.trims import articles
from app.engine.tracker import enrich
from app.services import alert_history as history
from app.services.engine_service import TrimsEngineService
from app.services.persistence import InMemoryRepository
from app.services.remote import RemoteFile
from app.services.store import SourceSnapshot, SourceStore


HISTORY = '/api/trims/tracker/history'
SYNC = '/api/trims/tracker/sync'
STATUS = '/api/sources/status'
ROLES = {'meeting', 'bom', 'master', 'plan'}
LINKS = {'drive': 'https://drive.google.com/file/d/abc/view', 'onedrive': 'https://1drv.ms/u/abc'}
LEGACY = dict(id='event1', key='D|TOP|TEE|S|RED|100|wh_short', buyer='B', po='1', article='A',
              alert='wh_short', label='Short', severity='breach', state='open', ack_by='Anna',
              first_seen='2025-01-01', last_checked='2025-01-02')


def snapshot(qty=100, wh=10):
    dims = ['D', 'Top', 'Tee', 'S', 'Red', qty]
    meeting = {1: 'RUNNING', 10: 'B', 11: '1', 19: 'A', 69: 5, 71: wh, **dict(enumerate(dims, 12))}
    bom = {4: 'B', 6: '1', 22: 'YES', **dict(enumerate(dims, 7))}
    return ([(3, meeting)], [(1, {22: 'Knife'}), (2, {}), (3, bom)],
            {'M': [(1, {}), (2, {6: 'B', 7: '1'})]}, {})


@pytest.fixture
def engine(client, monkeypatch):
    monkeypatch.setattr('app.services.engine_service.ingest', lambda *args: snapshot())
    monkeypatch.setattr('app.services.engine_service.report', lambda *args, **kwargs: {})
    for role in ROLES:
        filename = 'm.xlsx' if role == 'meeting' else role + '.xlsb'
        assert client.post('/api/upload', data={'role': role}, files={'file': (filename, b'x')}).is_success
    service = TrimsEngineService.for_user('test-user', client.app.state.sessions)
    service.refresh()
    return service


class Files:
    def __init__(self, *workbooks):
        self.files = [RemoteFile(f'{i}.xlsx', data) for i, data in enumerate(workbooks)]
        self.calls = 0

    async def fetch(self, link):
        self.calls += 1
        return self.files


def connect(client, via, data):
    if via in LINKS:
        setattr(client.app.state, via + '_fetcher', Files(data))
        return client.post('/api/sources/' + via, json={'role': 'history', 'link': LINKS[via]})
    return client.post(via, data={'role': 'history'}, files={'file': ('history.xlsx', data)})


def test_repository_never_restores_or_saves_history():
    repo = InMemoryRepository()
    old = SourceSnapshot('history', 'upload', 'old.xlsx', None, history.build_workbook([]), None)
    repo.save('alice', old)
    assert SourceStore('alice', repo).get('history') is None
    store = SourceStore('bob', repo)
    store.set_snapshot(old)
    store.set_snapshot(SourceSnapshot('plan', 'upload', 'plan.xlsb', None, b'x', None))
    assert [item.role for item in repo.load_all('bob')] == ['plan']


@pytest.mark.parametrize('via', [HISTORY, '/api/upload', *LINKS])
def test_replacement_visible_everywhere_and_separate_from_refresh(client, engine, via):
    assert set(client.get(STATUS).json()) == ROLES
    assert client.post(SYNC).json()['open'] == 2
    assert set(client.get(STATUS).json()) == ROLES
    data = history.build_workbook([LEGACY], {'Knife': 'packing', 'Unused': 'stitching'})
    assert connect(client, via, data).is_success
    assert [r['id'] for r in client.get(HISTORY).json()['history']] == ['event1']
    for path in ('/api/trims/articles', '/api/trims/po-tracker'):
        row = client.get(path).json()['articles'][0]
        assert row['id'] == 'D|TOP|TEE|S|RED|100'
        assert row['tracker']['checks']['cutting']['trims']['state'] == 'none'
    assert set(client.get(STATUS).json()) == ROLES | {'history'}
    assert client.get(HISTORY, headers={'X-Atlas-User': 'other'}).json()['history'] == []
    assert set(client.post('/api/sources/refresh').json()) == ROLES
    if via in LINKS:
        assert getattr(client.app.state, via + '_fetcher').calls == 1
    synced = client.post(SYNC).json()['history']
    assert len(synced) == 1 and synced[0]['id'] == 'event1'
    rows, overrides = history.load_history(client.get(HISTORY + '.xlsx').content)
    assert rows == synced and overrides == {'knife': 'packing', 'unused': 'stitching'}
    SourceStore.for_user('test-user', client.app.state.sessions).clear()
    assert client.get(HISTORY).json() == {'history': [], 'overrides': {}}


def saved(wb):
    out = BytesIO()
    wb.save(out)
    return out.getvalue()


@pytest.mark.parametrize('via', [HISTORY, '/api/upload', *LINKS])
def test_reject_invalid_without_losing_synced_edits(client, engine, via):
    assert connect(client, HISTORY, history.build_workbook([], {'Knife': 'packing'})).is_success
    before = client.post(SYNC).json()['history']
    assert before
    for data in (b'', b'not excel', saved(Workbook())):
        assert connect(client, via, data).status_code == 422
        assert client.get(HISTORY).json()['history'] == before
        assert client.get('/api/trims/po-tracker').json()['trim_stages']['Knife'] == 'packing'
        assert client.get(STATUS).json()['history']['source_kind'] == 'upload'


@pytest.mark.parametrize('via', [HISTORY, '/api/upload', *LINKS])
def test_size_limit_before_parsing(client, monkeypatch, via):
    monkeypatch.setenv('MAX_UPLOAD_BYTES', '5')
    client.app.state.settings.max_upload_bytes = 5
    assert connect(client, via, b'123456').status_code == 413
    assert set(client.get(STATUS).json()) == ROLES


def test_ambiguous_onedrive_folder_does_not_choose_arbitrary_history(client):
    client.app.state.onedrive_fetcher = Files(history.build_workbook([]), history.build_workbook([LEGACY]))
    response = client.post('/api/sources/onedrive', json={'role': 'history', 'link': LINKS['onedrive']})
    assert response.status_code == 422
    assert set(client.get(STATUS).json()) == ROLES


@pytest.mark.parametrize('sheet,cell,value,expect_error', [
    ('History', 'A1', 'Key', True),        # 'Key' at header row - malformed value
    ('History', 'B2', None, True),          # None at data row - malformed
    ('History', 'F2', None, True),          # None at data row - malformed
    ('History', 'I2', 'typo', True),        # 'typo' at data row - malformed
    ('History', 'J2', 'never', True),       # 'never' at data row - malformed
    ('History', 'O2', '=1+2', False),       # Formula cell at data row - ALLOWED (retains formula value)
    ('TrimStages', 'A1', 'wrong', True),    # 'wrong' at header row - malformed
    ('TrimStages', 'B2', 'invalid', True),  # 'invalid' at data row - malformed
])
def test_malformed_sheet_is_not_partially_imported(sheet, cell, value, expect_error):
    wb = load_workbook(BytesIO(history.build_workbook([LEGACY], {'Knife': 'packing'})))
    wb[sheet][cell] = value
    if expect_error:
        with pytest.raises(ValueError):
            history.load_history(saved(wb))
    else:
        # Formula cell - should be accepted, no ValueError expected
        history.load_history(saved(wb))


def test_no_duplicate_open_events_or_ids_but_resolved_events_can_recur():
    for copy in (dict(LEGACY, id='event2'), dict(LEGACY, state='resolved', resolved_at='2025-01-03')):
        with pytest.raises(ValueError):
            history.load_history(history.build_workbook([LEGACY, copy]))
    closed = dict(LEGACY, id='older', state='resolved', resolved_at='2025-01-03')
    assert len(history.load_history(history.build_workbook([closed, LEGACY]))[0]) == 2


def test_literal_excel_strings_and_unused_groups_survive_without_engine(client):
    row = dict(LEGACY, detail='=1+1', ack_by='+Bob', article='@item', buyer='-buyer')
    data = history.build_workbook([row], {'=group': 'packing', 'other': 'unknown'})
    assert connect(client, HISTORY, data).is_success
    wb = load_workbook(BytesIO(client.get(HISTORY + '.xlsx').content))
    for sheet, cell, expected in [('History', 'O2', '=1+1'), ('History', 'L2', '+Bob'),
                                   ('History', 'E2', '@item'), ('History', 'D2', '-buyer'),
                                   ('TrimStages', 'A2', '=group')]:
        assert wb[sheet][cell].data_type == 's' and wb[sheet][cell].value == expected


def test_missing_engine_cannot_resolve_imported_history(client):
    assert connect(client, HISTORY, history.build_workbook([LEGACY])).is_success
    assert client.post(SYNC).status_code == 409
    assert client.get(HISTORY).json()['history'][0]['state'] == 'open'


@pytest.mark.parametrize('reason', ['different_input', 'yesterday', 'engine_error', 'source_error', 'no_articles'])
def test_unusable_engine_never_mutates_history(client, engine, reason, monkeypatch):
    before = client.post(SYNC).json()['history']
    if reason == 'different_input':
        client.post('/api/upload', data={'role': 'meeting'}, files={'file': ('new.xlsx', b'new')})
    elif reason == 'yesterday':
        monkeypatch.setattr(engine, '_as_of', dt.date(2000, 1, 1))
    elif reason == 'engine_error':
        monkeypatch.setattr(engine, '_error', 'failed refresh')
    elif reason == 'source_error':
        client.app.state.drive_fetcher = Files()
        assert client.post('/api/sources/drive', json={'role': 'meeting', 'link': LINKS['drive']}).status_code == 502
    else:
        monkeypatch.setattr(engine, '_snapshot', ([], [], {}, {}))
    assert client.post(SYNC).status_code == 409
    assert client.get(HISTORY).json()['history'] == before


def test_history_identity_excludes_quantity_and_scopes_legacy_events():
    old = articles(snapshot())[0]
    new = articles(snapshot(120))[0]
    assert old['id'] != new['id']
    def alerts(*items):
        return [r for r in history.current_alerts(enrich(items)) if r['alert'] == 'wh_short']
    assert alerts(old)[0]['key'] == alerts(new)[0]['key']
    variants = [dict(new, **{field: 'other'}) for field in (
        'buyer', 'po', 'design_no', 'design', 'product', 'size', 'colour', 'article', 'process')]
    current = alerts(new, *variants)
    assert len({r['key'] for r in current}) == 1 + len(variants)
    rows, _ = history.merge([LEGACY], alerts(new, new, dict(new, po='2')), '2026-12-26')
    assert len(rows) == 2 and all(r['state'] == 'open' for r in rows)
    assert rows[0]['id'] == 'event1' and rows[0]['ack_by'] == 'Anna'
    assert rows[0]['first_seen'] == '2025-01-01' and rows[0]['key'] == current[0]['key']
    assert rows[1]['po'] == '2'


def test_partial_snapshot_does_not_prove_other_po_or_missing_wh_is_clear(client, engine, monkeypatch):
    other = dict(LEGACY, id='event2', po='2')
    assert connect(client, HISTORY, history.build_workbook([LEGACY, other])).is_success
    monkeypatch.setattr(engine, '_snapshot', snapshot(wh=None))
    result = client.post(SYNC).json()['history']
    assert [r['state'] for r in result[:2]] == ['open', 'open']
    monkeypatch.setattr(engine, '_snapshot', snapshot(wh=120))
    result = client.post(SYNC).json()['history']
    assert [r['state'] for r in result[:2]] == ['resolved', 'open']
