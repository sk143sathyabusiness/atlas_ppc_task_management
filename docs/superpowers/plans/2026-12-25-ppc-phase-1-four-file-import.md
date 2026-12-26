# Phase 1: Four-file import + engine bridge

## Goal

Give Atlas a four-slot import page (Meeting, BOM, Trims Master, Factory Plan) where each slot accepts Upload, Google Drive link, or OneDrive link, wire Atlas to the Trims Automation engine (`trims-automation-api.onrender.com`) with shared-key auth, expose a full-history articles endpoint (plan-window independent), render match/warning summaries, and fix `production_apply` identity handling so reimports are idempotent.

## Scope check

**In:**
- Four file slots on `ImportPlanPage.tsx`, each with Upload / Drive / OneDrive mode tabs
- 60 s status poll while the page is mounted; Refresh-all button
- `ATLAS_SERVICE_KEY` + `X-Atlas-Key` / `X-Atlas-User` auth on every engine endpoint Atlas calls
- Per-user `SourceStore` and `TrimsEngineService` registries
- `articles(snapshot)` engine function + `GET /api/trims/articles` (all running articles, not plan-window filtered)
- `engineClient.ts` in Atlas frontend
- `production_apply` identity: stable key `buyer|po|designNo|design|article|size|colour|process`, client-side lookup by `identity_key` before insert/update
- Golden fixtures from the four real workbooks in `.Trims_IDE/private/inputs/`

**Out:**
- Drive/OneDrive live-update polish (stale banners, reconnect UX) — Phase 5
- Stores confirmation UI — Phase 4
- Widening `report()` week window — Phase 7
- Reporting dashboards, notification emails — Phase 9

**Decisions locked:**
- Q2: shared `ATLAS_SERVICE_KEY` env var in Cloudflare; engine trusts Atlas for user id; refuse header-less requests (401 bad/missing key, 400 missing user)
- Q3: Drive/OneDrive source tabs **included** in Phase 1
- Identity: client-side lookup by `identity_key`; no SQL migration unless lookup proves insufficient

## Architecture

```
ImportPlanPage (4 slots x Upload|Drive|OneDrive)
        |
        v
engineClient.ts  --X-Atlas-Key/X-Atlas-User-->  FastAPI (Render)
        |                                             |
        |                                             +-- /api/upload
        |                                             +-- /api/sources/{drive,onedrive,refresh,status}
        |                                             +-- /api/trims/{articles,status,refresh}
        |
        +-- production_apply rpc --> Supabase (identity_key lookup)
```

Consumes: nothing from prior phases (first phase).
Produces: `articles()` response shape consumed by Phases 2, 3, 4, 6, 7; `engineClient.ts` surface consumed by all later UI phases; identity contract consumed by every reimport path.

## File structure

**Engine — `Trims_automation/backend/`:**

| File | Action | Purpose |
|---|---|---|
| `app/core/config.py` | modify | add `atlas_service_key` field (env `ATLAS_SERVICE_KEY`) |
| `app/api/deps.py` | create | `current_user` dependency: 401 bad/missing key, 400 missing user |
| `app/services/store.py` | modify | `SourceStore` per-user registry keyed by user id (replace process-global) |
| `app/services/engine_service.py` | modify | `TrimsEngineService` per-user registry keyed by user id |
| `app/api/upload.py` | modify | require `current_user` |
| `app/api/sources.py` | modify | require `current_user` on drive/onedrive/refresh/status |
| `app/api/engine.py` | modify | require `current_user`; register `GET /api/trims/articles` |
| `app/engine/trims.py` | modify | add `articles(snapshot)` function |
| `tests/test_atlas_sessions.py` | create | auth + per-user isolation tests |
| `tests/test_engine_articles.py` | create | articles() tests incl. plan-less PP rows |

**Atlas — `Task_management_application/frontend/`:**

| File | Action | Purpose |
|---|---|---|
| `src/production/engineClient.ts` | create | typed client for all engine endpoints, header injection |
| `src/production/import.ts` | modify | stable identity key builder; keep `parseMeeting` for local preview |
| `src/pages/ImportPlanPage.tsx` | modify | four slots with mode tabs, status chips, poll, articles summary |
| `src/production/__fixtures__/` | create | golden fixtures from the four real workbooks |
| `tests/engineClient.test.ts` | create | endpoint call shapes + header injection |
| `tests/importPlan.test.ts` | create | slot mode switching, link submit, error rendering |

**Config (no code):** Cloudflare Pages env `VITE_ENGINE_API_URL=https://trims-automation-api.onrender.com`, `VITE_ATLAS_SERVICE_KEY` (if client sends key; prefer Worker-proxied header — see Task 2 note). Render env `ATLAS_SERVICE_KEY`.

## TDD tasks

### Task 1: Golden fixtures

Write tests first, then extract fixtures.

1. Copy the four real workbooks from `Trims_automation/.Trims_IDE/private/inputs/` (`OVER ALL MEETING FILE.xlsx`, `BOM WITH ARTICLE WISE DETAILS NEW1.xlsb`, `Trims File Master1.xlsb`, `OVER ALL FACTORY PLAN.xlsb`) into `frontend/src/production/__fixtures__/`.
2. Write `tests/importPlan.test.ts`:
   - `meeting fixture parses to ~3042 running articles`
   - `bom fixture reports 519 missing, 2370 unique, 153 ambiguous matches`
   - `master fixture reports 122 missing, 2920 unique matches`
   - `plan fixture loads without row-cap errors (MAX_PLAN_ROWS=8000 respected)`
3. Run `npm test` — fail (fixtures not wired).
4. Wire fixture loading through existing `readProduction` / `matchTrims` — tests pass.

### Task 2: Engine session store + auth header

1. Write `tests/test_atlas_sessions.py`:
   - `missing atlas key returns 401` — POST `/api/upload` without `X-Atlas-Key`
   - `wrong atlas key returns 401`
   - `missing user header returns 400`
   - `two users get isolated source stores` — user A upload does not appear in user B `GET /api/sources/status`
   - `two users get isolated engine services` — user A refresh does not flip user B `GET /api/trims/status`
   - `all source endpoints reject header-less requests` (drive, onedrive, refresh, status)
   - `all trims endpoints reject header-less requests` (articles, status, refresh, summary, rows)
2. Run `pytest -q` — fail.
3. Implement:
   - `config.py`: `atlas_service_key: str = ""` from env `ATLAS_SERVICE_KEY`
   - `app/api/deps.py`:
     ```python
     async def current_user(request: Request) -> str:
         key = request.headers.get("X-Atlas-Key")
         expected = request.app.state.settings.atlas_service_key
         if not expected or key != expected:
             raise HTTPException(401, "invalid atlas key")
         user = request.headers.get("X-Atlas-User")
         if not user:
             raise HTTPException(400, "X-Atlas-User required")
         return user
     ```
   - `store.py`: `SourceStore.for_user(user_id)` classmethod returning a per-user instance (registry dict guarded by lock); `configure(repository)` still sets the repository for all instances
   - `engine_service.py`: `TrimsEngineService.for_user(user_id)` same pattern; module-level `engine_service` becomes a facade or is removed in favor of lookup
   - Each router endpoint takes `user: str = Depends(current_user)` and resolves its store/service via `for_user(user)`
4. Run `pytest -q` — all pass.

**Note on client key exposure:** if the Atlas client must send the key, prefer having the Cloudflare Worker inject `X-Atlas-Key` from a Worker secret and strip it from client-sent headers, so the key never ships in the bundle. Task 5 implements client-side only `X-Atlas-User` + optional `VITE_ENGINE_API_URL`; Worker header injection is a deploy-time follow-up recorded in handover.

### Task 3: `articles(snapshot)` + `GET /api/trims/articles`

1. Write `tests/test_engine_articles.py`:
   - `articles returns one row per running meeting article` (not plan-window filtered)
   - `plan-less PP date rows survive` — a running article with empty col A appears with `pp: null`
   - `dec 2025 PP articles appear` — old PP dates are not dropped
   - `each article carries bom_match unique|ambiguous|missing and master_match`
   - `article id is stable across calls` (same input → same id)
   - `duplicate meeting identity produces duplicate_meeting_article warning, not a crash`
   - endpoint: `GET /api/trims/articles` returns `{articles, as_of, version}` with auth headers
2. Run `pytest -q` — fail.
3. Implement in `app/engine/trims.py`:
   ```python
   def articles(snapshot):
       # snapshot = (meeting_rows, bom, master, plan) from ingest()
       # For each RUNNING meeting row (same filter as ingest):
       #   id = signature(row, mi=[12..17])
       #   fields: buyer(K), po(L), design_no(M), design(N), product, size, colour,
       #           article, process, pp(A), ex(F), ordered(R), wh_qty(?), issued(BD)
       #   bom_match via signature vs bom (bi=[7..12]) -> unique|ambiguous|missing + bom_rows
       #   master_match via existing master_state lookup
       #   warnings: check_master_match, confirm_order_split, duplicate_meeting_article,
       #             check_warehouse_qty, article_bom_review (same rules as report())
       # Sort by pp (nulls last) then id.
   ```
   Do **not** call `report()`; reuse `signature`, `one`, `master_state` helpers only.
4. Add route in `app/api/engine.py`:
   ```python
   @router.get("/api/trims/articles")
   async def trims_articles(user: str = Depends(current_user)):
       svc = TrimsEngineService.for_user(user)
       data = svc.get_data()
       if data is None:
           return {"articles": [], "as_of": None, "version": None}
       return {"articles": articles(data), "as_of": ..., "version": ...}
   ```
5. Run `pytest -q` — pass.

### Task 4: ImportPlanPage four-slot rework + mode tabs + poll

1. Write `tests/importPlan.test.ts`:
   - `renders four slots: Meeting, BOM, Trims Master, Factory Plan`
   - `each slot shows Upload, Drive, OneDrive tabs`
   - `switching to Drive shows link input; submit calls setDriveLink`
   - `switching to OneDrive shows link input; submit calls setOneDriveLink`
   - `upload mode calls uploadSource with role`
   - `status chip shows source_kind and last_synced`
   - `last_error renders as alert`
   - `Refresh all button calls refreshSources then refetches statuses`
   - `poll calls getStatuses on interval while mounted (fake timers)`
2. Run `npm test` — fail.
3. Implement in `ImportPlanPage.tsx`:
   - `FILE_SLOTS` stays four roles with titles
   - Per-slot card: mode tab strip (Upload | Drive | OneDrive), content per mode, `StatusChip` (source_kind, last_synced, error)
   - Header: Refresh-all button → `refreshSources()` → `getStatuses()` → refetch articles
   - `useEffect`: `setInterval(getStatuses, 60_000)` while mounted; clear on unmount
   - Local preview via existing `readProduction` remains for upload mode (instant feedback)
4. Run `npm test` — pass.

### Task 5: `engineClient.ts` full surface → articles wiring

1. Write `tests/engineClient.test.ts`:
   - `uploadSource posts FormData with role and file`
   - `setDriveLink posts {role, link} to /api/sources/drive`
   - `setOneDriveLink posts {role, link} to /api/sources/onedrive`
   - `getStatuses gets /api/sources/status`
   - `refreshSources posts /api/sources/refresh`
   - `fetchStatus gets /api/trims/status`
   - `fetchArticles gets /api/trims/articles`
   - `runRefresh posts /api/trims/refresh`
   - `every request sends X-Atlas-User header`
   - `base URL comes from VITE_ENGINE_API_URL`
   - `non-2xx throws with server detail message`
2. Run `npm test` — fail.
3. Implement `src/production/engineClient.ts`:
   ```ts
   const BASE = import.meta.env.VITE_ENGINE_API_URL ?? "";
   function headers(): Record<string, string> {
     return { "X-Atlas-User": currentUser() }; // from Supabase session
   }
   export async function uploadSource(role: Role, file: File): Promise<SourceStatus> ...
   export async function setDriveLink(role: Role, link: string): Promise<SourceStatus> ...
   export async function setOneDriveLink(role: Role, link: string): Promise<SourceStatus> ...
   export async function getStatuses(): Promise<Record<Role, SourceStatus>> ...
   export async function refreshSources(): Promise<Record<Role, SourceStatus>> ...
   export async function fetchStatus(): Promise<TrimsStatus> ...
   export async function fetchArticles(): Promise<ArticlesResponse> ...
   export async function runRefresh(): Promise<{job_id: string}> ...
   ```
4. Wire ImportPlanPage: after all four slots have `has_document`, call `runRefresh()` then poll `fetchStatus()` until `data_available`, then `fetchArticles()` and render the summary strip (total articles, bom missing/ambiguous counts, master missing count, warnings count).
5. Run `npm test` + `npm run lint` + `npm run build` — pass.

### Task 6: `production_apply` identity fix + client-side lookup + idempotency

1. Write `tests/importPlan.test.ts` additions:
   - `identity key is buyer|po|designNo|design|article|size|colour|process`
   - `reimport of same workbook sends update op (not import) for existing identity_key`
   - `new article sends import op with identity`
   - `changed PO or article sends update with note requiring review` (client blocks silent identity change)
2. Write engine-side nothing; Atlas-only + existing SQL. Run `npm test` — fail.
3. Implement:
   - `src/production/import.ts`: add
     ```ts
     export function identityKey(c: Article): string {
       return [c.buyer, c.po, c.designNo, c.design, c.article, c.size, c.colour, c.process]
         .map(norm).join("|");
     }
     ```
   - `ImportPlanPage.tsx` `saveAll()`:
     1. Build rows with `identity: identityKey(c)`
     2. `supabase.from('production_lines').select('id, version, identity_key').in('identity_key', keys)` (batched)
     3. Existing → `production_apply` with `{op:'update', line:id, version, note:'reimport from <file>', ...cmd}`
        New → `{op:'import', identity, ...cmd}`
     4. If `l.identity_key !== newKey` for a matched line (shouldn't happen with exact lookup) → block and surface review UI
4. SQL side: `production_apply` update path already raises `'Review changes and provide a reason'` when `l.identity_key is distinct from d->>'identity'` — keep as safety net; create path already requires `d->>'identity'`, `po`, `buyer` — no migration needed.
5. Run `npm test` — pass.

### Task 7: Manual verification with real workbooks

1. Start engine locally (`uvicorn app.main:app` in `Trims_automation/backend`) with `ATLAS_SERVICE_KEY=test-key`.
2. Start Atlas (`npm run dev` in `frontend/`) with `VITE_ENGINE_API_URL=http://127.0.0.1:8000`.
3. Upload the four real files through the UI; verify:
   - Articles count ≈ 3,042 running
   - BOM: 519 missing, 2,370 unique, 153 ambiguous
   - Master: 122 missing, 2,920 unique
   - Plan-less PP rows (255) present in articles list
   - Drive/OneDrive tabs render and reject invalid links with 422
   - Reimport same meeting file → zero duplicate lines (idempotent)
4. Run `npm run lint`, `npm run build`, `python -m pytest -q` — all pass.
5. Record deploy steps (Render env, Cloudflare env, Worker header injection) in `.ai/HANDOVER.md`.

## Data contracts

### `GET /api/trims/articles` response
```json
{
  "articles": [
    {
      "id": "stable-signature",
      "buyer": "...", "po": "...", "design_no": "...", "design": "...",
      "product": "...", "size": "...", "colour": "...", "article": "...", "process": "...",
      "pp": "2026-05-12" | null, "ex": "2026-06-01" | null,
      "ordered": 500, "wh_qty": 480 | null, "issued": 0,
      "bom_match": "unique" | "ambiguous" | "missing",
      "bom_rows": 3,
      "master_match": "unique" | "missing",
      "warnings": ["check_warehouse_qty"]
    }
  ],
  "as_of": "2026-12-25T...",
  "version": ["sha-meeting", "sha-bom", "sha-master", "sha-plan"]
}
```

### Identity key
`norm(buyer) | norm(po) | norm(designNo) | norm(design) | norm(article) | norm(size) | norm(colour) | norm(process)` — `norm` = uppercase, trim, collapse whitespace.

### Headers (every engine request)
- `X-Atlas-Key`: shared secret (Worker-injected in production)
- `X-Atlas-User`: Supabase user id

## Acceptance checklist

- [ ] Four slots render with Upload/Drive/OneDrive tabs
- [ ] 60 s poll updates status chips without user action
- [ ] Refresh-all reloads statuses then articles
- [ ] Articles list shows ≈3,042 rows from real meeting file, including 255 plan-less PP rows
- [ ] BOM/master match counts match golden numbers (519/2370/153, 122/2920)
- [ ] Header-less engine requests get 401/400
- [ ] Two users' sources/services are isolated
- [ ] Reimporting the same meeting file creates zero duplicate `production_lines`
- [ ] New article → import op; existing → update op with note
- [ ] `pytest -q`, `npm test`, `npm run lint`, `npm run build` all pass

## Dependencies

None (first phase).

## Refine at phase start

- Exact `articles()` field names may shift slightly when Task 3 lands; Phases 2/3/4/6/7 documents reference `wh_qty`, `issued`, `stages` — confirm against final shape before those phases start.
- Worker header injection (key never in client bundle) is a deploy-time task; if deferred, record as known gap in handover.
