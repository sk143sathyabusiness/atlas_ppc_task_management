# Phase 7: Ageing / ex-factory

## Goal

Give PPC an ageing view of running articles against their PP dates (buckets 0–7 / 8–14 / 15–30 / 31+ days, plus missing-PP) computed in `Asia/Kolkata`, with ex-factory (col F) exposure and shipped-vs-pending split — reusing the existing `achievement.py` logic where possible instead of rebuilding date maths.

## Scope check

**In:**
- Ageing bucket per article from meeting col A (PP date): overdue days relative to `as_of` in `Asia/Kolkata`
- Buckets: `0–7d | 8–14d | 15–30d | 31+d | missing_pp`
- Ex-factory date (col F) + ex-factory overdue flag
- Shipped (EX) vs pending split per bucket
- `/ageing` route: bucket filter, summary strip, table; `as_of` date picker (default today IST)
- Golden from real data @ 25 Dec 2026: 0–7d = 62, 8–14d = 191, 15–30d = 301, 31+d = 2,233, missing = 255
- Reuse `achievement.py` `assess`/`summarize` where its semantics fit; extend rather than fork

**Out:**
- PP date editing / rescheduling UI (PPC edits in workbook; engine reads)
- Per-stage ageing (ageing is article-level)
- Notification of ageing breaches — Phase 9
- Assignment of overdue articles — Phase 8 (consumes this view)

**Decisions carried:**
- Ageing: PP meeting/assignment/commitment/dependency dates; timezone `Asia/Kolkata` (user-locked)
- Reimports must not duplicate tasks/progress — ageing is derived, no storage, naturally idempotent

## Architecture

Consumes: Phase 1 `articles()` (pp, ex, shipped fields), `achievement.py` (`assess`, `summarize`, `rank` — already has date/ageing helpers against master).
Produces: `ageing` object on articles — consumed by Phase 8 (overdue prioritisation), Phase 9 (ageing report/alerts).

```
articles(snapshot)
  + ageing: {
      days: number | null,          // as_of - pp, Asia/Kolkata, null if pp missing
      bucket: "0-7" | "8-14" | "15-30" | "31+" | "missing_pp",
      ex_days: number | null,       // as_of - ex
      ex_overdue: boolean,          // ex < as_of && shipped < ordered
      shipped: boolean
    }
recompute on every articles() call with as_of query param (default: today IST)
achievement.py: reuse date parsing + bucket helpers; add pp/ex awareness if absent
```

**Refine at phase start:** read `achievement.py` current `assess`/`summarize` signatures — confirm which helpers take `as_of` and whether they already bucket overdue days; extend if the bucket boundaries differ.

## File structure

**Engine — `Trims_automation/backend/`:**

| File | Action | Purpose |
|---|---|---|
| `app/engine/achievement.py` | modify (if needed) | expose/reuse bucket helpers: `age_bucket(days)`, `as_of_ist(now)` |
| `app/engine/trims.py` | modify | extend `articles()` with `ageing`; accept `?as_of=` on the endpoint |
| `app/api/engine.py` | modify | parse/validate `as_of` query param (ISO date) |
| `tests/test_engine_ageing.py` | create | bucket rules + IST handling + golden counts |

**Atlas — `Task_management_application/frontend/`:**

| File | Action | Purpose |
|---|---|---|
| `src/production/ageing.ts` | create | pure: `ageBucket(days)`, `ageingSummary(rows)`, `fmtAge(days)` |
| `src/pages/AgeingPage.tsx` | create | bucket chips, as_of picker, summary, table |
| `src/pages/ImportPlanPage.tsx` | modify | summary strip: overdue (31+) count + link `/ageing` |
| `src/App.tsx` | modify | register `/ageing` inside `RequireAuth` |
| `tests/ageing.test.ts` | create | bucket boundaries, IST date math, summary, page rendering |

## TDD tasks

### Task 1: Bucket helpers + IST `as_of`

1. Write `tests/test_engine_ageing.py`:
   - `age_bucket(0..7) → "0-7"; (8..14) → "8-14"; (15..30) → "15-30"; (31+) → "31+"`
   - `negative days (future PP) → "0-7"` (due soon, not a separate bucket)
   - `missing pp → bucket missing_pp, days null`
   - `as_of defaults to today Asia/Kolkata (not UTC)`
   - `?as_of=2026-12-25 respected`
   - `golden @2026-12-25: 62 / 191 / 301 / 2233 / 255`
2. Run `pytest -q` — fail.
3. Add/reuse helpers in `achievement.py` (`age_bucket`, `as_of_ist`); extend `articles()` with `ageing`; add `as_of` parsing in `app/api/engine.py` GET `/api/trims/articles`.
4. Run `pytest -q` — pass.

### Task 2: Client ageing helpers

1. Write `tests/ageing.test.ts`:
   - `ageBucket boundaries match engine rules (0-7, 8-14, 15-30, 31+, missing_pp)`
   - `negative days → 0-7`
   - `ageingSummary counts sum to total; missing_pp counted separately`
   - `fmtAge: 5 → "5d"; null → "—"`
   - `ex_overdue true only when ex < as_of && shipped incomplete`
2. Run `npm test` — fail.
3. Implement `src/production/ageing.ts`.
4. Run `npm test` — pass.

### Task 3: Engine response shape freeze

1. Extend `test_engine_ageing.py`:
   - `each article carries ageing.{days,bucket,ex_days,ex_overdue,shipped}`
   - `additive only — Phases 1–6 consumers unbroken`
   - `golden bucket totals unchanged when as_of omitted (defaults today)`
2. Confirm/extend `articles()` accordingly.
3. Run `pytest -q` — pass.

### Task 4: AgeingPage UI

1. Write `tests/ageing.test.ts` additions:
   - `renders bucket chips: All | 0–7 | 8–14 | 15–30 | 31+ | Missing PP`
   - `as_of date input defaults to today; changing it refetches with ?as_of=`
   - `summary strip: bucket counts matching golden shape`
   - `table: buyer, po, article, pp date, age, bucket chip, ex date, shipped/pending`
   - `31+ rows sortable by age desc (default)`
   - `uses fetchArticles({asOf}) from engineClient`
2. Run `npm test` — fail.
3. Implement `src/pages/AgeingPage.tsx`; extend `engineClient.fetchArticles` with optional `asOf` param; register `/ageing` in `App.tsx`.
4. Wire ImportPlanPage: overdue (31+) + missing PP counts + link "View ageing → /ageing".
5. Run `npm test` + `npm run lint` + `npm run build` — pass.

### Task 5: Manual verification with real workbooks

1. Import four real files (Phase 1 flow).
2. `/ageing` with as_of = 2026-12-25: buckets exactly 62 / 191 / 301 / 2,233 / 255 (sum 3,042).
3. Change as_of to a nearby date → counts shift plausibly; today default matches when run on 25 Dec 2026.
4. Ex-factory overdue flags appear for shipped-incomplete articles past ex date.
5. Reimport → ageing stable (derived).
6. `pytest -q`, `npm test`, `npm run lint`, `npm run build` — pass.

## Data contracts

### Ageing field on article (additive)
```ts
{
  ...Phase6Article,
  ageing: {
    days: number | null;                 // as_of - pp, IST
    bucket: "0-7" | "8-14" | "15-30" | "31+" | "missing_pp";
    ex_days: number | null;
    ex_overdue: boolean;
    shipped: boolean;                    // shipped >= ordered
  }
}
```

### Endpoint
- `GET /api/trims/articles?as_of=YYYY-MM-DD` (optional; default today IST)

### Route
- `GET /ageing` (authenticated shell)

## Acceptance checklist

- [ ] Golden buckets @2026-12-25: 62 / 191 / 301 / 2,233 / 255
- [ ] All date maths in Asia/Kolkata; `as_of` picker works
- [ ] Missing PP articles shown honestly (255), never silently bucketed
- [ ] Ex-factory overdue + shipped/pending split correct
- [ ] Reimport keeps ageing stable (derived)
- [ ] `pytest -q`, `npm test`, `npm run lint`, `npm run build` pass

## Dependencies

Phase 1 (articles endpoint + engineClient, pp/ex fields). `achievement.py` reuse. Route/table pattern from Phases 2–6.

## Refine at phase start

- Read `achievement.py` `assess`/`summarize` signatures; confirm reuse vs extend.
- Confirm col F is ex-factory and col A is PP (header rows of `OVER ALL MEETING FILE.xlsx`).
- Decide whether `ageing` recomputes per request (stateless, chosen) or is cached per snapshot.
