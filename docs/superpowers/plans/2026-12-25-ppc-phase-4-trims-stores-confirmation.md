# Phase 4: Trims / Stores confirmation

## Goal

Let Stores enter trim receipts (quantity + reference) against articles in Atlas, let the production line confirm receipt, and have the engine compute trim coverage per article from the BOM (51 trim groups) against receipts — surfacing under-covered and over-covered articles so PPC can chase trims before cutting starts.

## Scope check

**In:**
- `POST /api/trims/receipt` engine endpoint: record receipt `{article_id, trim_group, qty, reference, entered_by}` under the Atlas user session
- Coverage computation: BOM required qty per trim group vs sum of receipts → `covered | partial | missing | over`
- Receipts UI (Stores entry form + per-article receipt history) and line confirmation state
- Coverage fields on `articles()` response (additive)
- Tests against real BOM/master data: golden BOM match 519 missing / 2,370 unique / 153 ambiguous; Master 122 missing / 2,920 unique; 51 trim groups

**Out:**
- Purchase-order / vendor management for trims — not in workbook
- Stores inventory ledger beyond receipts (stock on hand, issues) — Phase 2 covers warehouse fabric only
- Ageing of receipts — Phase 7
- Notification when coverage partial — Phase 9

**Decisions carried (user-locked):**
- Stores enters receipts + reference **in Atlas**; line confirms; **Atlas computes coverage** (engine-side computation, Atlas-side data entry)
- Identity/idempotency from Phase 1 — receipts are keyed by stable article id, reimport must not duplicate receipts
- BOM match warnings already surface in Phase 1 `articles()` — this phase adds coverage on top

## Architecture

Consumes: Phase 1 `articles()` + `engineClient.ts`; BOM match fields (`bom_match`, `bom_rows`) from Phase 1.
Produces: `POST /api/trims/receipt` + `receipts` / `coverage` on article shape — consumed by Phase 7 (trims ageing), Phase 8 (assignment to stores), Phase 9 (coverage alerts).

```
Stores UI (Atlas) --POST /api/trims/receipt--> FastAPI (Render)
Line confirms     --POST /api/trims/receipt {confirmed:true}--> FastAPI
                                                  |
                                                  v
                              per-user receipt store (keyed by article_id + trim_group)
                                                  |
articles(snapshot) <---- coverage(receipts, bom) -+
  + coverage: { status, groups: [{ trim_group, required, received, reference, confirmed }] }
```

Receipt storage: per-user, in-process store alongside `SourceStore`/`TrimsEngineService` registries from Phase 1 (same `for_user` pattern). Persist to Supabase only if in-process loss on Render restart proves unacceptable — record decision at phase start (default: in-process + export/import via existing evidence bundle pattern is overkill; simple Supabase table `trim_receipts` is the likely landing spot — see Refine).

## File structure

**Engine — `Trims_automation/backend/`:**

| File | Action | Purpose |
|---|---|---|
| `app/services/receipts.py` | create | per-user receipt store: add, list, confirm, sum-by-article |
| `app/api/trims_receipts.py` | create | `POST /api/trims/receipt`, `GET /api/trims/receipts` |
| `app/engine/trims.py` | modify | `coverage(snapshot, receipts)` helper; extend `articles()` with `coverage` |
| `app/main.py` | modify | include receipts router |
| `tests/test_trims_receipts.py` | create | receipt CRUD + auth + idempotency |
| `tests/test_engine_coverage.py` | create | coverage rules + golden BOM numbers |

**Atlas — `Task_management_application/frontend/`:**

| File | Action | Purpose |
|---|---|---|
| `src/production/receipts.ts` | create | typed client: `addReceipt`, `listReceipts`, `confirmReceipt` |
| `src/production/coverage.ts` | pure helpers | `coverageStatus`, `coverageSummary` |
| `src/pages/TrimsPage.tsx` | create | coverage table + receipt entry form + line confirm |
| `src/pages/ImportPlanPage.tsx` | modify | summary strip gains coverage counts + link `/trims` |
| `src/App.tsx` | modify | register `/trims` inside `RequireAuth` |
| `tests/receipts.test.ts` | create | client shapes + coverage helpers |
| `tests/trimsPage.test.ts` | create | form submit, confirm, filters |

## TDD tasks

### Task 1: Receipt store + endpoint

1. Write `tests/test_trims_receipts.py`:
   - `missing atlas key returns 401` (same auth as Phase 1 endpoints)
   - `POST /api/trims/receipt stores qty + reference + entered_by`
   - `same article_id + trim_group + reference is idempotent` (re-post updates qty, does not duplicate)
   - `GET /api/trims/receipts lists receipts for the calling user only`
   - `two users' receipts are isolated`
   - `confirm flips confirmed=true with confirming user recorded`
   - `missing article_id or trim_group returns 422`
2. Run `pytest -q` — fail.
3. Implement `app/services/receipts.py` (per-user registry, `for_user` pattern from Phase 1) + `app/api/trims_receipts.py` routes + wire router in `main.py`.
4. Run `pytest -q` — pass.

### Task 2: Coverage computation (engine)

1. Write `tests/test_engine_coverage.py`:
   - `coverage compares bom required qty vs received sum per trim group`
   - `no receipts → status missing for every required group`
   - `partial receipts → status partial with received < required`
   - `received >= required → covered`
   - `received > required → over`
   - `golden: article with bom_match unique gets groups from its bom rows; missing match gets coverage: null (cannot compute)`
   - `golden: BOM match counts unchanged — 519 missing / 2370 unique / 153 ambiguous` (regression guard on Phase 1)
   - `51 trim groups appear across coverage of real BOM`
2. Run `pytest -q` — fail.
3. Implement `coverage(snapshot, receipts)` in `trims.py`; call from `articles()` to attach `coverage` field (null when `bom_match == "missing"`).
4. Run `pytest -q` — pass.

### Task 3: receipts client + coverage helpers (Atlas)

1. Write `tests/receipts.test.ts`:
   - `addReceipt posts {article_id, trim_group, qty, reference}`
   - `confirmReceipt posts confirm flag`
   - `listReceipts gets /api/trims/receipts`
   - `every request sends X-Atlas-User`
   - `coverageStatus(null) → null; partial/covered/over/missing rules`
   - `coverageSummary counts by status from fixture rows`
2. Run `npm test` — fail.
3. Implement `src/production/receipts.ts` + `src/production/coverage.ts`.
4. Run `npm test` — pass.

### Task 4: TrimsPage UI

1. Write `tests/trimsPage.test.ts`:
   - `renders coverage filter chips: All | Missing | Partial | Covered | Over`
   - `receipt form: trim group select, qty input, reference input, submit`
   - `submit calls addReceipt then refetches`
   - `line confirm button calls confirmReceipt`
   - `articles with bom_match missing show "cannot compute" not fake 0`
   - `uses fetchArticles + listReceipts`
2. Run `npm test` — fail.
3. Implement `src/pages/TrimsPage.tsx`:
   - Load `fetchArticles()` + `listReceipts()`
   - Summary strip: coverage status counts
   - Table: buyer, po, article, trim groups (expandable), required, received, status chip, reference, confirm state
   - Receipt entry form per row (or drawer)
   - Register route `/trims` in `App.tsx` (new route only)
4. Wire ImportPlanPage summary: coverage counts + link "View trims → /trims".
5. Run `npm test` + `npm run lint` + `npm run build` — pass.

### Task 5: Manual verification with real workbooks

1. Import the four real files (Phase 1 flow).
2. Open `/trims`: golden BOM match counts intact (519 / 2,370 / 153); Master counts intact (122 / 2,920); 51 trim groups visible.
3. Enter a receipt for one unique-match article → coverage flips partial → covered.
4. Reimport BOM file → receipts survive (keyed by article id + trim_group, not by file).
5. `pytest -q`, `npm test`, `npm run lint`, `npm run build` — pass.

## Data contracts

### `POST /api/trims/receipt`
```json
// request
{ "article_id": "stable-signature", "trim_group": "zipper", "qty": 500,
  "reference": "PO-123/GRN-456", "confirm": false }
// response
{ "article_id": "...", "trim_group": "zipper", "qty": 500, "reference": "...",
  "entered_by": "user-id", "confirmed": false, "confirmed_by": null }
```

### Coverage field on article (additive to Phase 1–3)
```ts
{
  ...Phase3Article,
  coverage: {
    status: "covered" | "partial" | "missing" | "over" | null,  // null = bom_match missing
    groups: [{
      trim_group: string;
      required: number;
      received: number;
      reference: string | null;
      confirmed: boolean;
      status: "covered" | "partial" | "missing" | "over";
    }]
  } | null
}
```

### Routes
- `POST /api/trims/receipt`, `GET /api/trims/receipts` (engine, auth headers)
- `GET /trims` (Atlas, authenticated shell)

## Acceptance checklist

- [ ] Stores can enter qty + reference; line can confirm
- [ ] Receipts idempotent (same key updates, never duplicates)
- [ ] Per-user receipt isolation
- [ ] Coverage computes only when `bom_match` is unique/ambiguous; missing match → null (honest)
- [ ] Real-data golden counts intact: BOM 519/2,370/153; Master 122/2,920; 51 trim groups
- [ ] Reimport of any file does not delete or duplicate receipts
- [ ] `/trims` filters and summary work
- [ ] `pytest -q`, `npm test`, `npm run lint`, `npm run build` pass

## Dependencies

Phase 1 (articles endpoint, auth, engineClient, stable article ids). Phase 2/3 route + table pattern reuse.

## Refine at phase start

- **Receipt persistence:** default in-process per-user store; if Render restarts lose receipts unacceptably, add Supabase table `trim_receipts(article_id, trim_group, qty, reference, entered_by, confirmed, confirmed_by, updated_at)` with RLS — decide with user before Task 1 implementation.
- BOM `required` qty source: confirm per-trim-group required qty location in `BOM WITH ARTICLE WISE DETAILS NEW1.xlsb` (per-article row vs group total) from workbook headers.
- Confirm trim group name normalization (case/whitespace) between BOM and receipt entry.
