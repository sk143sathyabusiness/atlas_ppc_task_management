# Phase 9: Reporting & notifications

## Goal

Aggregate everything built in Phases 1–8 into a PPC-facing reporting view, and optionally notify the right people (assignment released, ageing breach, packing short) via email — with notifications opt-in, idempotent, and never breaking the core dashboard if the mail provider is absent.

## Scope check

**In:**
- `/reports` route: cross-phase aggregates (articles, warehouse discrepancies, stage progress, trims coverage, packing readiness, ageing buckets, open/released tasks)
- Export: CSV download of the current report (client-side, no new engine endpoint)
- Notification events (opt-in): `task_released` → assignee, `ageing_breach` (31+ bucket grows / PP within 3 days), `packing_short` (ready_to_pack && short)
- Notification log table (who/what/when/sent) — idempotent per (event_key, recipient), reimport-safe
- Email transport: pluggable — if `RESEND_API_KEY`/SMTP env absent, log-only mode (`status: "disabled"`), app fully functional
- Final polish: consistent empty/loading/error states across all routes, README runbook update

**Out:**
- SMS/WhatsApp/push — email only
- Scheduled cron inside engine — notifications fire on state transitions observed by Atlas polling (or a light Worker cron if already configured; refine)
- Custom report builder / arbitrary filters — fixed set of aggregates
- Historical report archive — current snapshot only

**Decisions carried:**
- Ageing breaches reference Phase 7 buckets (31+ / missing PP)
- Assignment release from Phase 8 triggers `task_released`
- Packing short from Phase 6 readiness triggers `packing_short`
- No emojis; lucide-react icons only; hover via Tailwind only (repo conventions)

## Architecture

Consumes: Phases 1–8 data (articles endpoint aggregates client-side; tasks via Supabase; notifications recorded in Supabase).
Produces: `/reports` route + `notifications` table + email sender — final polish closes the product.

```
fetchArticles + listTasks + existing summary endpoints
  -> src/production/report.ts pure aggregate (matches engine golden totals)
  -> ReportsPage render + CSV export (client Blob)

State transitions (client-observed after poll):
  task_released     -> notify assignee email
  ageing_breach     -> notify PPC (once per article per week — event_key)
  packing_short     -> notify packing lead / PPC
notifications(event_key unique) -> email or log-only
```

**Refine at phase start:** choose email provider (Resend vs SMTP vs Supabase edge function mail); decide notification trigger point (on release action immediately vs post-poll diff); confirm cron availability on Cloudflare Worker (triggers) for ageing sweep.

## File structure

**Atlas — `Task_management_application/`:**

| File | Action | Purpose |
|---|---|---|
| `backend/supabase/migrations/<ts>_notifications.sql` | create | `notifications` table: `event_key` unique, `kind`, `recipient`, `subject`, `body`, `status` (pending/sent/disabled/failed), `created_at`; RLS |
| `backend/supabase/functions/notify/index.ts` (or Worker route) | create | send email via provider; log-only when no key; idempotent on `event_key` |
| `frontend/src/production/report.ts` | create | pure: `buildReport(articles, tasks)` → all aggregates; `toCsv(report)` |
| `frontend/src/production/notify.ts` | create | client triggers: `notifyTaskReleased(task)`, `notifyAgeingBreaches(articles)`, `notifyPackingShort(rows)` — fire-and-forget |
| `frontend/src/pages/ReportsPage.tsx` | create | aggregate cards, ageing breakdown, CSV export button |
| `frontend/src/pages/ImportPlanPage.tsx` | modify | final summary strip: link "Open report → /reports" |
| `frontend/src/App.tsx` | modify | register `/reports` inside `RequireAuth` |
| `frontend/tests/report.test.ts` | create | aggregate math vs golden totals; CSV shape |
| `frontend/tests/notify.test.ts` | create | event_key idempotency, log-only mode, no duplicate fire |
| `frontend/tests/reportsPage.test.tsx` | create | cards render, export button, empty state |

**Engine — `Trims_automation/backend/`:** no changes (reporting is Atlas-side aggregation of existing endpoints).

## TDD tasks

### Task 1: Report aggregation (pure)

1. Write `tests/report.test.ts`:
   - `buildReport matches golden: articles 3042, packed 476, shipped 228`
   - `warehouse discrepancies 19/9/33 preserved`
   - `ageing buckets 62/191/301/2233/255 (as_of 2026-12-25)`
   - `stage counts cutting>0 1240, sewing>0 916`
   - `bom_match 519 missing / 153 ambiguous; master 122 missing`
   - `task counts: draft N, released M from injected task list`
   - `toCsv: header row + one row per article; stable column order; no formulas (=, +, -, @ prefixed cells neutralised)`
   - `empty articles → report with zeroed aggregates, not throw`
2. Run `npm test` — fail.
3. Implement `src/production/report.ts`.
4. Run `npm test` — pass.

### Task 2: Notification log + idempotency (DB)

1. Write migration `notifications.sql` (table above) + tests:
   - `insert same event_key twice → single row (unique)`
   - `status transitions pending → sent | disabled | failed`
   - `RLS: authenticated read; write via service role path only`
2. Apply migration.
3. Smoke-test insert/upsert.

### Task 3: Notify function (log-only first)

1. Write `tests/notify.test.ts`:
   - `no API key → status "disabled", no external call, row still recorded`
   - `with key → provider invoked once; row status "sent"`
   - `same event_key re-trigger → no second provider call`
   - `task_released event_key = "task_released:{task_id}"`
   - `ageing event_key = "ageing:{article_id}:{week_iso}"` (once per article per week)
   - `packing_short event_key = "packing_short:{article_id}"`
   - `failure → status "failed", error captured, retry allowed`
2. Run `npm test` — fail.
3. Implement notify function (Worker route or Supabase edge function per repo convention) + `src/production/notify.ts` client triggers.
4. Run `npm test` — pass.

### Task 4: Wire triggers to Phase 6–8 actions

1. Write tests:
   - `releasing a task fires task_released exactly once`
   - `AgeingPage load with 31+ articles fires ageing notifies deduped by event_key`
   - `PackingPage load with short rows fires packing_short deduped`
   - `no key configured → all triggers still succeed (log-only), UI unaffected`
2. Implement wiring in `TasksPage` (after release), `AgeingPage`/`PackingPage` (post-fetch effect).
3. Run `npm test` — pass.

### Task 5: ReportsPage UI + CSV export

1. Write `tests/reportsPage.test.tsx`:
   - `renders aggregate cards: Articles, WH discrepancies, Stages, Trims, Packing, Ageing, Tasks`
   - `ageing breakdown shows five buckets with counts`
   - `Export CSV button downloads via toCsv (Blob, filename atlas-report-YYYY-MM-DD.csv)`
   - `empty/loading/error states handled`
   - `uses fetchArticles + listTasks`
2. Run `npm test` — fail.
3. Implement `src/pages/ReportsPage.tsx`; register `/reports` in `App.tsx`.
4. ImportPlanPage final strip: link "Open report → /reports".
5. Run `npm test` + `npm run lint` + `npm run build` — pass.

### Task 6: Final polish + manual verification

1. Sweep all routes (`/import`, `/warehouse`, `/stages`, `/trims`, `/packing`, `/ageing`, `/tasks`, `/reports`) for consistent empty/loading/error states; fix inconsistencies only (no redesign).
2. Full manual pass with real four workbooks:
   - import → every route renders correct golden totals
   - create/release a task → notification row `sent` or `disabled` (no key)
   - reimport → no duplicate tasks, notifications, or count drift
   - CSV export opens in Excel with expected rows
3. Update `README` runbook: env vars (`ATLAS_SERVICE_KEY`, optional email key), route map, golden-fixture verification steps.
4. `pytest -q`, `npm test`, `npm run lint`, `npm run build` — pass.
5. Commit set + request user permission for deploy (per repo rules — deploy only on explicit ask).

## Data contracts

### Report shape
```ts
{
  articles: { total, packed, shipped, missing_pp },
  warehouse: { ok, missing, zero, shortfall },          // Phase 2 buckets
  stages: { cutting, sewing, checking },                 // progress >0 counts
  trims: { bom_missing, bom_ambiguous, master_missing },
  packing: Record<PackingReadiness, number>,             // Phase 6
  ageing: Record<"0-7"|"8-14"|"15-30"|"31+"|"missing_pp", number>,
  tasks: { draft, released }
}
```

### Notification row
```ts
{ id, event_key unique, kind: "task_released"|"ageing_breach"|"packing_short",
  recipient, subject, body, status: "pending"|"sent"|"disabled"|"failed",
  error?, created_at }
```

### Routes
- `GET /reports` (authenticated shell)

## Acceptance checklist

- [ ] Report aggregates match golden totals from real workbooks
- [ ] CSV export correct, formula-safe, stable columns
- [ ] Notifications idempotent (event_key), log-only works with zero config
- [ ] task_released / ageing_breach / packing_short fire exactly once each
- [ ] All eight routes share consistent empty/loading/error states
- [ ] README runbook updated
- [ ] `pytest -q`, `npm test`, `npm run lint`, `npm run build` pass
- [ ] Deploy only after explicit user permission

## Dependencies

Phases 1–8 (all data + actions). Email provider choice (refine at start). Repo deploy conventions (GitHub → Cloudflare Pages/Worker — deploy gated on user).

## Refine at phase start

- Email provider: Resend vs SMTP vs Supabase mail — pick one; log-only default.
- Trigger timing: immediate on action (chosen for release) vs post-poll diff (chosen for ageing/packing).
- Whether a Worker cron sweeps ageing daily (Cloudflare triggers) or only on page load.
- Confirm notification recipients: assignee email from `staff` table; PPC group address for breaches.
