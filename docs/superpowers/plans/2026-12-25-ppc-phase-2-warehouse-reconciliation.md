# Phase 2: Warehouse / fabric reconciliation

## Goal

Surface warehouse planning quantities (cols W/AC/AG fabric refs, BB commit, BC issue date, BD issued, BT plan), flag discrepancies between warehouse-issued quantity and packed/ordered quantity, and give PPC a reconciliation view they can act on — all on top of Phase 1's `articles()` endpoint.

## Scope check

**In:**
- Extend `articles()` with warehouse fields (`wh_plan`, `wh_commit`, `wh_issue_date`, `issued`, `wh_fabric_refs`)
- Discrepancy computation: `issued vs packed`, `wh_qty vs packed` (missing / zero / shortfall)
- Reconciliation UI on ImportPlanPage or a new `/warehouse` view under the authenticated shell
- Tests against real data: 61 packed-row discrepancies (19 WH missing, 9 zero, 33 WH < packed), BD issued = 0 across all rows

**Out:**
- Physically writing back to the warehouse system — read-only reconciliation
- Fabric quality/lot tracking — not in workbook
- Stores confirmation flow — Phase 4
- Packing readiness confirmation — Phase 6

**Decisions carried:**
- Packing shows BOTH WH planning comparison AND physical packing readiness (separately) — this phase does the WH planning comparison half
- Ageing, assignment — later phases

## Architecture

Consumes: Phase 1 `GET /api/trims/articles` shape and `engineClient.ts` (`fetchArticles`).
Produces: extended article shape `wh_*` fields + `discrepancy` object — consumed by Phase 6 (WH planning comparison) and Phase 7 (shipped views).

```
articles(snapshot)
  + wh_plan (BT), wh_commit (BB), wh_issue_date (BC), issued (BD)
  + wh_fabric_refs {W, AC, AG} raw values
  + discrepancy: { kind: "missing"|"zero"|"shortfall"|"ok", shortfall_qty }
       derived from wh_qty vs packed (EK from meeting row; EK lands Phase 6,
       for now compare wh_qty vs ordered as interim, refine at phase start)
```

**Refine at phase start:** Phase 1 final field names (`wh_qty` already in articles; confirm `packed` availability — if EK not yet plumbed, interim rule uses `ordered` and the Phase 6 doc supersedes).

## File structure

**Engine — `Trims_automation/backend/`:**

| File | Action | Purpose |
|---|---|---|
| `app/engine/trims.py` | modify | extend `articles()` with WH fields + `discrepancy` |
| `tests/test_engine_warehouse.py` | create | WH field extraction + discrepancy rules |

**Atlas — `Task_management_application/frontend/`:**

| File | Action | Purpose |
|---|---|---|
| `src/production/warehouse.ts` | create | discrepancy helpers, summary counts (pure) |
| `src/pages/ImportPlanPage.tsx` | modify | articles summary gains discrepancy counts + link to detail |
| `src/pages/WarehousePage.tsx` | create | reconciliation table: filter by discrepancy kind, sort, export-ready rows |
| `tests/warehouse.test.ts` | create | discrepancy rules + summary counts |

## TDD tasks

### Task 1: WH field extraction in `articles()`

1. Write `tests/test_engine_warehouse.py`:
   - `articles carry wh_plan, wh_commit, wh_issue_date, issued from meeting cols BT/BB/BC/BD`
   - `fabric refs W, AC, AG are preserved as raw strings`
   - `issued is 0 for all real meeting rows (BD column empty)` — golden assertion
   - `wh_plan missing when BT empty → wh_plan: null`
2. Run `pytest -q` — fail.
3. Extend `articles()` in `trims.py` to read those columns per running row.
4. Run `pytest -q` — pass.

### Task 2: Discrepancy rules (pure)

1. Write `tests/warehouse.test.ts`:
   - `missing wh_qty + packed>0 → kind missing`
   - `wh_qty=0 + packed>0 → kind zero`
   - `wh_qty < packed → kind shortfall with shortfall_qty = packed - wh_qty`
   - `wh_qty >= packed → kind ok`
   - `no packed → kind ok (not evaluated yet)` (interim until Phase 6)
   - summary: `counts by kind match golden: 19 missing, 9 zero, 33 shortfall` (fixture-derived)
2. Run `npm test` — fail.
3. Implement `src/production/warehouse.ts`:
   ```ts
   export type DiscrepancyKind = "missing" | "zero" | "shortfall" | "ok";
   export interface Discrepancy { kind: DiscrepancyKind; shortfall_qty: number | null; }
   export function discrepancy(whQty: number | null, packed: number): Discrepancy;
   export function discrepancySummary(rows: Article[]): Record<DiscrepancyKind, number>;
   ```
4. Run `npm test` — pass.

### Task 3: Engine exposes discrepancy in articles response

1. Extend `test_engine_warehouse.py`:
   - `articles response includes discrepancy object per row`
   - `endpoint response shape unchanged otherwise` (backward compatible with Phase 1 consumers)
2. Compute discrepancy inside `articles()` (engine-side so API consumers get it for free) using same rules; return `discrepancy` field.
3. Run `pytest -q` — pass.

### Task 4: WarehousePage reconciliation UI

1. Write `tests/warehouse.test.ts` additions:
   - `renders discrepancy filter chips: All | Missing | Zero | Shortfall | Ok`
   - `filter shows only matching rows`
   - `shortfall rows show shortfall_qty`
   - `summary header shows counts per kind`
   - `uses fetchArticles from engineClient`
2. Run `npm test` — fail.
3. Implement `src/pages/WarehousePage.tsx`:
   - Load `fetchArticles()`
   - Summary strip: counts by kind (real-data targets: 19 / 9 / 33)
   - Table: buyer, po, article, size, colour, wh_qty, packed, discrepancy chip
   - Filter chips + text search
   - Register route `/warehouse` in `App.tsx` inside `RequireAuth` (new route only — no unrelated UI changes)
4. Wire ImportPlanPage articles summary: discrepancy counts + link "View reconciliation → /warehouse".
5. Run `npm test` + `npm run lint` + `npm run build` — pass.

### Task 5: Manual verification with real workbooks

1. Import the four real files (Phase 1 flow).
2. Open `/warehouse`: verify 61 discrepancies total, counts 19/9/33, BD issued all zero.
3. Reimport meeting file → discrepancy counts unchanged (idempotent).
4. `pytest -q`, `npm test`, `npm run lint`, `npm run build` — pass.

## Data contracts

### Extended article field (additive to Phase 1)
```ts
{
  ...Phase1Article,
  wh_plan: number | null,        // BT
  wh_commit: string | null,      // BB
  wh_issue_date: string | null,  // BC
  issued: number,                // BD (0 in real data)
  wh_fabric_refs: { w: string | null; ac: string | null; ag: string | null },
  discrepancy: { kind: "missing"|"zero"|"shortfall"|"ok"; shortfall_qty: number | null }
}
```

### Route
- `GET /warehouse` (authenticated shell)

## Acceptance checklist

- [ ] Articles response includes WH fields + discrepancy (additive, Phase 1 consumers unbroken)
- [ ] `/warehouse` shows 61 discrepancies from real data (19/9/33)
- [ ] BD issued = 0 surfaced honestly (no invented data)
- [ ] Filter chips work; summary counts correct
- [ ] Reimport keeps counts stable
- [ ] `pytest -q`, `npm test`, `npm run lint`, `npm run build` pass

## Dependencies

Phase 1 (articles endpoint, engineClient, ImportPlanPage summary strip).

## Refine at phase start

- Whether `packed` (EK) is available in articles after Phase 1; if not, interim discrepancy compares `wh_qty vs ordered` and this doc's rule table is updated when Phase 6 lands EK.
- Exact WH column letters confirmed against `OVER ALL MEETING FILE.xlsx` at implementation time (BB/BC/BD/BT per current analysis).
