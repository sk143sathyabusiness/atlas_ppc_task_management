# Phase 3: Cutting / sewing / checking stages

## Goal

Expose the three production stages — cutting (meeting cols BM/BR), sewing (CG/CI), checking (DR/DU) — as first-class fields on every article, compute per-stage progress status and stage-level summary counts, and give PPC a stage view they can filter by (not started / in progress / complete) — on top of Phase 1's `articles()` endpoint.

## Scope check

**In:**
- Extend `articles()` with stage fields: `cutting` (BM qty), `cutting_target` (BR), `sewing` (CG), `sewing_target` (CI), `checking` (DR), `checking_target` (DU)
- Derived per-stage status: `not_started | in_progress | complete` (qty vs ordered/target rules)
- Stage summary counts — golden: cutting > 0 = 1,240; sewing > 0 = 916
- Stage filter UI (stage chips / route section) reusing the WarehousePage table pattern
- Tests against real meeting workbook data

**Out:**
- Physical stage write-back (engine is read-only against workbook)
- Stage-wise manpower / machine loading — not in workbook
- Packing readiness — Phase 6
- Ageing per stage — Phase 7
- Assignment of stage owners — Phase 8

**Decisions carried:**
- Identity / idempotency from Phase 1 applies to any new derived rows
- WH discrepancy view from Phase 2 stays separate; stage view is its own route/section

## Architecture

Consumes: Phase 1 `GET /api/trims/articles` shape, `engineClient.ts` (`fetchArticles`), Phase 2 route pattern (`/warehouse` → `/stages`).
Produces: stage fields on the article shape + `stage_status` derived object — consumed by Phase 6 (progress vs packing), Phase 7 (stage ageing views), Phase 8 (assignment by stage).

```
articles(snapshot)
  + cutting (BM), cutting_target (BR)
  + sewing (CG), sewing_target (CI)
  + checking (DR), checking_target (DU)
  + stages: {
      cutting:  { qty, target, status },
      sewing:   { qty, target, status },
      checking: { qty, target, status }
    }
  status rules (per stage):
    qty == 0            -> not_started
    qty > 0 && qty < target (or ordered when target empty) -> in_progress
    qty >= target (or ordered) -> complete
```

**Refine at phase start:** confirm Phase 1 final field names for `ordered`; confirm whether BM/CG/DR are issued-qty or completed-qty columns in the real workbook (read header rows of `OVER ALL MEETING FILE.xlsx` cols BM/CG/DR before locking status rules).

## File structure

**Engine — `Trims_automation/backend/`:**

| File | Action | Purpose |
|---|---|---|
| `app/engine/trims.py` | modify | extend `articles()` with stage qty/target + derived status |
| `tests/test_engine_stages.py` | create | stage field extraction + status rules + golden counts |

**Atlas — `Task_management_application/frontend/`:**

| File | Action | Purpose |
|---|---|---|
| `src/production/stages.ts` | create | pure helpers: `stageStatus(qty, target)`, `stageSummary(rows)` |
| `src/pages/StagesPage.tsx` | create | stage view: filter by stage + status, table, summary strip |
| `src/pages/ImportPlanPage.tsx` | modify | articles summary gains stage counts + link to `/stages` |
| `src/App.tsx` | modify | register `/stages` inside `RequireAuth` (new route only) |
| `tests/stages.test.ts` | create | status rules + summary counts + page rendering |

## TDD tasks

### Task 1: Stage field extraction in `articles()`

1. Write `tests/test_engine_stages.py`:
   - `articles carry cutting (BM) and cutting_target (BR)`
   - `articles carry sewing (CG) and sewing_target (CI)`
   - `articles carry checking (DR) and checking_target (DU)`
   - `missing stage cells → null, not 0` (empty cell ≠ zero progress)
   - `golden: 1240 running articles have cutting > 0`
   - `golden: 916 running articles have sewing > 0`
2. Run `pytest -q` — fail.
3. Extend `articles()` in `trims.py` to read those six columns per running row (same pattern as Phase 2 WH fields).
4. Run `pytest -q` — pass.

### Task 2: Stage status rules (pure)

1. Write `tests/stages.test.ts`:
   - `qty 0 → not_started`
   - `qty null → not_started` (unreported, not falsely complete)
   - `0 < qty < target → in_progress`
   - `qty >= target → complete`
   - `empty target falls back to ordered as denominator`
   - `qty > 0 with no target and no ordered → in_progress` (cannot prove complete)
   - summary from fixture: `cutting in_progress/complete/not_started counts sum to total articles`
2. Run `npm test` — fail.
3. Implement `src/production/stages.ts`:
   ```ts
   export type StageStatus = "not_started" | "in_progress" | "complete";
   export interface StageState { qty: number | null; target: number | null; status: StageStatus; }
   export function stageStatus(qty: number | null, target: number | null, ordered: number | null): StageStatus;
   export function stageOf(article: Article, stage: "cutting"|"sewing"|"checking"): StageState;
   export function stageSummary(rows: Article[]): Record<"cutting"|"sewing"|"checking", Record<StageStatus, number>>;
   ```
4. Run `npm test` — pass.

### Task 3: Engine exposes `stages` object in articles response

1. Extend `test_engine_stages.py`:
   - `each article carries stages.{cutting,sewing,checking} with qty/target/status`
   - `status rules match client rules` (same fallback-to-ordered behaviour, asserted engine-side)
   - `endpoint response remains backward compatible` (additive only — Phase 1/2 consumers unbroken)
2. Implement derived `stages` inside `articles()` (engine-side so every API consumer gets it).
3. Run `pytest -q` — pass.

### Task 4: StagesPage UI

1. Write `tests/stages.test.ts` additions:
   - `renders stage selector: Cutting | Sewing | Checking`
   - `renders status filter chips: All | Not started | In progress | Complete`
   - `filter shows only matching rows`
   - `summary header shows status counts for selected stage`
   - `uses fetchArticles from engineClient`
   - `ImportPlanPage summary links to /stages`
2. Run `npm test` — fail.
3. Implement `src/pages/StagesPage.tsx`:
   - Load `fetchArticles()`
   - Stage selector (default cutting)
   - Summary strip: not_started / in_progress / complete counts for selected stage
   - Table: buyer, po, article, size, colour, qty, target, status chip
   - Register route `/stages` in `App.tsx` inside `RequireAuth` (new route only — no unrelated UI changes)
4. Wire ImportPlanPage articles summary: cutting/sewing >0 counts (1,240 / 916 targets) + link "View stages → /stages".
5. Run `npm test` + `npm run lint` + `npm run build` — pass.

### Task 5: Manual verification with real workbooks

1. Import the four real files (Phase 1 flow).
2. Open `/stages`: cutting >0 = 1,240, sewing >0 = 916; status buckets sum to ≈3,042 per stage.
3. Reimport meeting file → stage counts unchanged (idempotent).
4. `pytest -q`, `npm test`, `npm run lint`, `npm run build` — pass.

## Data contracts

### Extended article fields (additive to Phase 1/2)
```ts
{
  ...Phase2Article,
  cutting: number | null,         // BM
  cutting_target: number | null,  // BR
  sewing: number | null,          // CG
  sewing_target: number | null,   // CI
  checking: number | null,        // DR
  checking_target: number | null, // DU
  stages: {
    cutting:  { qty: number | null; target: number | null; status: StageStatus },
    sewing:   { qty: number | null; target: number | null; status: StageStatus },
    checking: { qty: number | null; target: number | null; status: StageStatus }
  }
}
```

### StageStatus
`"not_started" | "in_progress" | "complete"` — rule: `qty==null or qty==0 → not_started`; `target (or ordered fallback) empty and qty>0 → in_progress`; `qty >= target → complete`; else `in_progress`.

### Route
- `GET /stages` (authenticated shell)

## Acceptance checklist

- [ ] Articles response includes stage qty/target/status (additive; Phase 1/2 consumers unbroken)
- [ ] `/stages` shows cutting >0 = 1,240 and sewing >0 = 916 from real data
- [ ] Status buckets sum to total articles for each stage
- [ ] Empty cells render as not_started, never as complete
- [ ] Stage + status filters work; summary counts correct
- [ ] Reimport keeps counts stable
- [ ] `pytest -q`, `npm test`, `npm run lint`, `npm run build` pass

## Dependencies

Phase 1 (articles endpoint, engineClient, ImportPlanPage summary strip). Phase 2 (route/table pattern from WarehousePage — reuse, do not duplicate logic).

## Refine at phase start

- Exact semantic of BM/CG/DR (issued vs completed) confirmed from workbook header rows before locking status rules.
- Confirm BR/CI/DU are per-row targets (not global) in the real file.
- Final Phase 1 `articles()` field names — adjust extraction if renamed.
