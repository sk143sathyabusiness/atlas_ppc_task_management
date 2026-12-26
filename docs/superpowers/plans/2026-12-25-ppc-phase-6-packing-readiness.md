# Phase 6: Packing readiness

## Goal

Show PPC whether each article is physically ready to pack — ordered qty vs warehouse-issued fabric vs cutting/sewing/checking progress vs already-packed qty — as a **separate view from the Phase 2 WH planning comparison**, so planning discrepancies and physical packing readiness never get conflated.

## Scope check

**In:**
- Packing cols from meeting workbook: EJ (packed qty), EK (packed target/planned), EY (goods-ready qty), EX/EZ (shipped — read-only passthrough for context)
- Physical readiness rule per article: derived `packing_readiness` state machine
- `/packing` route: readiness filter chips, summary strip, table
- Golden: packed > 0 = 476 articles (from real workbook)
- Regressions against Phase 2: WH planning discrepancy view stays on `/warehouse`, untouched semantics

**Out:**
- Carton/size-wise packing detail — not in workbook
- Shipment booking / forwarder — not in scope
- Ageing of packed-but-not-shipped — Phase 7
- Assignment of packing tasks — Phase 8
- Readiness alerts/emails — Phase 9

**Decisions carried (user-locked):**
- Packing shows **WH planning comparison AND physical packing readiness** as two separate views — this phase is the readiness half; `/warehouse` remains the comparison half.
- Identity/idempotency from Phase 1.

## Architecture

Consumes: Phase 1 `articles()` (ordered, stages from Phase 3), Phase 3 `stages` object.
Produces: `packing_readiness` field on articles — consumed by Phase 7 (ex-factory/ageing views use packed vs shipped), Phase 8 (assignment), Phase 9 (readiness report).

```
articles(snapshot)
  + packed (EJ), packed_target (EK), goods_ready (EY), shipped (EX)
  + packing_readiness:
      not_started    packed == 0/null
      in_progress    0 < packed < ordered (or target)
      ready_to_pack  stages all complete (cutting+sewing+checking) && packed == 0
      packed         packed >= ordered (or target)
      short          packed > 0 && packed < ordered && all stages complete
```

**Refine at phase start:** confirm EJ/EK/EY/EX semantics from workbook header rows (issued-to-packing vs completed-packing) before locking the state machine; confirm whether "ready_to_pack" should require all three stages complete or only checking complete.

## File structure

**Engine — `Trims_automation/backend/`:**

| File | Action | Purpose |
|---|---|---|
| `app/engine/trims.py` | modify | extend `articles()` with packed/packed_target/goods_ready/shipped + derived `packing_readiness` |
| `tests/test_engine_packing.py` | create | extraction + readiness rules + golden packed >0 = 476 |

**Atlas — `Task_management_application/frontend/`:**

| File | Action | Purpose |
|---|---|---|
| `src/production/packing.ts` | create | pure: `packingReadiness(row)`, `packingSummary(rows)` |
| `src/pages/PackingPage.tsx` | create | readiness chips, summary, table; explicit note linking to `/warehouse` for planning comparison |
| `src/pages/ImportPlanPage.tsx` | modify | summary strip gains packed count + link `/packing` |
| `src/App.tsx` | modify | register `/packing` inside `RequireAuth` |
| `tests/packing.test.ts` | create | readiness rules + summary + page rendering |

## TDD tasks

### Task 1: Packing field extraction

1. Write `tests/test_engine_packing.py`:
   - `articles carry packed (EJ), packed_target (EK), goods_ready (EY), shipped (EX)`
   - `empty cells → null not 0`
   - `golden: 476 running articles have packed > 0`
   - `golden: shipped count preserved (228 with shipped > 0)`
2. Run `pytest -q` — fail.
3. Extend `articles()` in `trims.py` with the four columns (same pattern as Phase 2/3).
4. Run `pytest -q` — pass.

### Task 2: Readiness rules (pure)

1. Write `tests/packing.test.ts`:
   - `packed 0/null → not_started`
   - `0 < packed < ordered → in_progress`
   - `packed >= ordered → packed`
   - `all stages complete && packed == 0 → ready_to_pack`
   - `all stages complete && 0 < packed < ordered → short`
   - `missing ordered + packed > 0 → in_progress` (cannot prove packed)
   - `packingSummary counts sum to total`
   - `readiness never depends on wh_qty discrepancy` (planning view stays separate)
2. Run `npm test` — fail.
3. Implement `src/production/packing.ts`:
   ```ts
   export type PackingReadiness = "not_started"|"in_progress"|"ready_to_pack"|"packed"|"short";
   export function packingReadiness(a: Article): PackingReadiness;
   export function packingSummary(rows: Article[]): Record<PackingReadiness, number>;
   ```
4. Run `npm test` — pass.

### Task 3: Engine exposes packing_readiness

1. Extend `test_engine_packing.py`:
   - `each article carries packing_readiness matching client rules`
   - `additive only — Phase 1–5 consumers unbroken`
   - `golden readiness buckets sum to ≈3042 running articles`
2. Implement derived `packing_readiness` in `articles()`.
3. Run `pytest -q` — pass.

### Task 4: PackingPage UI

1. Write `tests/packing.test.ts` additions:
   - `renders readiness chips: All | Not started | Ready to pack | In progress | Short | Packed`
   - `summary strip shows readiness counts`
   - `table shows buyer, po, article, ordered, packed, goods_ready, shipped, readiness chip`
   - `link "WH planning comparison → /warehouse" present (views stay separate)`
   - `uses fetchArticles from engineClient`
2. Run `npm test` — fail.
3. Implement `src/pages/PackingPage.tsx`; register `/packing` in `App.tsx` (new route only).
4. Wire ImportPlanPage: packed >0 count + link "View packing → /packing".
5. Run `npm test` + `npm run lint` + `npm run build` — pass.

### Task 5: Manual verification with real workbooks

1. Import four real files (Phase 1 flow).
2. `/packing`: packed > 0 = 476; shipped > 0 = 228; readiness buckets sum ≈ 3,042.
3. `/warehouse` still shows the 61 WH-vs-packed discrepancies (19 missing / 9 zero / 33 shortfall) — semantics unchanged.
4. Reimport → counts stable.
5. `pytest -q`, `npm test`, `npm run lint`, `npm run build` — pass.

## Data contracts

### Extended article fields (additive to Phases 1–4)
```ts
{
  ...Phase4Article,
  packed: number | null,          // EJ
  packed_target: number | null,   // EK
  goods_ready: number | null,     // EY
  shipped: number | null,         // EX
  packing_readiness: "not_started"|"in_progress"|"ready_to_pack"|"packed"|"short";
}
```

### Route
- `GET /packing` (authenticated shell)

## Acceptance checklist

- [ ] Packed/goods_ready/shipped fields extracted; golden 476 packed, 228 shipped
- [ ] Readiness buckets sum to total running articles
- [ ] `/packing` and `/warehouse` remain separate views with distinct semantics
- [ ] Reimport keeps counts stable
- [ ] `pytest -q`, `npm test`, `npm run lint`, `npm run build` pass

## Dependencies

Phase 1 (articles, engineClient), Phase 3 (stages for ready_to_pack rule), Phase 2 (route/table pattern; WH view untouched).

## Refine at phase start

- EJ/EK/EY/EX exact semantics from workbook headers before locking readiness rules.
- Whether ready_to_pack requires all three stages complete or only checking.
- Confirm shipped column letter (EX vs EV) from header row — earlier notes list both EV/EX.
