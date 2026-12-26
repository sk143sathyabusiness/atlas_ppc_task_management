# PO Tracker and Prior Alerts — A-to-Z Plan (2026-12-26)

## 1. Goal

One view per PO. Match the four uploaded files, then show five checks against the ex-factory date, with ageing and prior alerts.

The four files:
- **Meeting** — RUNNING rows only. One row = one article of one PO.
- **BOM** — which trim groups the article needs (columns marked YES).
- **Trims Master** — trim received/missing state.
- **Factory plan** — dated line plan by buyer/order. Gives planned qty per date and future capacity.

The five checks for each PO/article:
1. **WH qty vs PO qty**, plus fabric status and issue date.
2. **Cutting vs trims** — cutting trims must be covered before cutting.
3. **Stitching vs trims** — stitching trims must be covered before stitching.
4. **Packing vs PO qty** — packed and goods ready against ordered.
5. **Ex-factory** — days left or days late. Every check is read against this date.

## 2. What exists now (facts from code)

- Engine `articles()` in `Trims_automation/backend/app/engine/trims.py` already reads per RUNNING meeting row:
  - dates: PP (col A), EX (col F), PP/EX week and month
  - qty: PO qty (R/17), WH qty (71), issued (55), packed (140), packed balance (141), goods ready (154), shipped (151)
  - stages: cutting (69) + balance (70), stitching/sewing (86) + balance (87), checking inward (121), checked (124) + balance (125)
  - fabric: status (72), refs W/AC/AG (22/28/32)
  - trims: BOM match, Master match, coverage groups (received vs ordered qty), receipts entered in the app
  - ageing: PP days and bucket, EX days and overdue flag, shipped flag; discrepancy (WH vs packed)
- Frontend already has: `/warehouse`, `/stages`, `/packing`, `/ageing`, `/trims`, `/reports`, `/import-plan` with `MonthWeekBoard` (month/week by PP or EX, PO table).
- Gaps to fill:
  - Trims are not linked to a stage. The BOM gives trim groups; nothing says cutting vs stitching vs packing.
  - Fabric status values are not mapped to ready/not ready.
  - No per-PO check result, no alert history ("prior alert": first seen, still open, resolved).
  - Month/week SQL view covers `production_lines` only (ordered/released). No PO check columns.

## 3. Signal rules (per article, rolled up to PO)

Status words used everywhere: `ok`, `watch`, `breach`, `unknown`.

### 3.1 Warehouse and fabric
- WH vs PO: `wh_qty` null → unknown; 0 → breach; `< ordered` → breach with shortfall `ordered - wh_qty`; `>= ordered` → ok.
- WH vs packed: keep existing `discrepancy` (`missing`, `zero`, `shortfall`, `ok`).
- Fabric: map meeting col 72 values to ready / watch / breach. Default rule: contains "OK"/"READY"/"RECEIVED" → ok; blank → unknown; anything else → breach. Final list to confirm.
- Fabric date: `wh_issue_date` or `wh_commit` after EX date → watch.

### 3.2 Cutting vs trims
- Cutting target = ordered (existing `cutting_target`).
- Cutting trim set = trim groups tagged stage `cutting`.
- Trim ready per group: `received >= required` → covered; `0 < received < required` → partial; `0` → missing (existing `coverage.groups`).
- Cutting trims state = worst group state in the cutting set.
- Rules: cutting qty 0 and EX > 14 days → ok (not due); EX <= 14 days and cutting 0 → watch; cutting > 0 and cutting trims not covered → breach ("cutting started without trim cover"); cutting complete and trims partial → watch.
- Cutting pace: expected cutting % vs days used from PP to EX. If behind by more than 20 points → watch; behind by 35 → breach. Threshold to confirm.

### 3.3 Stitching vs trims
- Same as cutting, using `sewing` qty (col 86) and trim groups tagged `stitching`.
- Rule: stitching > 0 while stitching trims not covered → breach. Stitching > cutting → watch (data or input error).
- Pace check against EX date, same thresholds as cutting.

### 3.4 Packing vs PO qty
- Packed vs ordered (or `packed_target` = packed + balance; confirm which). Packed >= ordered → ok; 0 < packed < ordered → watch; 0 with EX <= 7 days or EX passed → breach.
- Goods ready vs ordered: goods ready < ordered and EX passed → breach.
- Packed > WH qty → alert "packed above WH qty" (already `discrepancy`).
- Packing trims (if any group is tagged `packing`) not covered → watch.

### 3.5 Ex-factory and ageing
- Days to EX = EX − today (Asia/Kolkata). `ex_days > 0` → late by that many days; `= 0` → due today; `< 0` → in N days.
- PP age buckets: 0-7, 8-14, 15-30, 31+ (existing).
- Stage age: days since PP with zero cutting, zero stitching, zero packing.
- Shipped >= ordered → closed, no alert.

### 3.6 Alert list (prior alerts)

| # | Key | Fires when | Colour |
|---|-----|-----------|--------|
| 1 | `wh_short` | WH < PO qty | red |
| 2 | `fabric_not_ready` | fabric breach | red |
| 3 | `cut_trim_missing` / `cut_trim_partial` | cutting trims missing / partial | red / amber |
| 4 | `stitch_trim_missing` / `stitch_trim_partial` | stitching trims missing / partial | red / amber |
| 5 | `cut_started_no_trim` | cutting > 0 and cutting trims not covered | red |
| 6 | `stitch_started_no_trim` | stitching > 0 and stitching trims not covered | red |
| 7 | `cut_behind` / `stitch_behind` | pace behind threshold | amber / red |
| 8 | `pack_short` | packed < ordered near/past EX | amber / red |
| 9 | `ex_overdue` | EX passed and not shipped | red |
| 10 | `ex_at_risk` | EX within 7 days and steps incomplete | amber |
| 11 | `no_bom` / `ambiguous_bom` / `no_master` | file match problem | grey |
| 12 | `packed_above_wh` | discrepancy is shortfall/zero/missing | red |

Each alert stores: PO, identity, alert key, severity, first seen, last checked, acknowledged by/at, resolved at. Re-open after resolve if it fires again → new row (history kept = "prior alert").

## 4. Colour system

Use the existing palette (emerald, sky, amber, rose, stone). No new colours.

| State | Meaning | Text | Chip bg | Dot / bar |
|-------|---------|------|---------|-----------|
| ok | covered / on track | emerald-800 | emerald-50 | emerald-500 |
| info | in future / due later | sky-700 | sky-50 | sky-500 |
| watch | partial / at risk | amber-800 | amber-50 | amber-500 |
| breach | missing / overdue | rose-700 | rose-50 | rose-500 |
| unknown | no data / no BOM | stone-600 | stone-100 | stone-400 |

Highlights:
- PO row: left 3px border in the worst state colour. Row background stays white, hover stone-50.
- Check cell: small chip with dot + short word (`OK`, `Short 120`, `Missing`, `Late +3d`, `No BOM`).
- Ageing: PP age chips by bucket (0-7 green, 8-14 sky, 15-30 amber, 31+ red). EX chip: `In 5d` sky, `Due today` amber, `+3d late` red, `Shipped` green.
- KPI tiles: count + dot in state colour. Progress bar fill: green >= target, amber 50-99%, red < 50%.
- Legend line on top of every board: five dots and words.
- Keep the existing MonthWeekBoard trims colours (covered green, partial amber, missing red, no BOM grey).

## 5. Architecture

### 5.1 Backend (engine, `../Trims_automation`)
- New `app/engine/tracker.py`:
  - `trim_stages(bom_header, master_header, overrides)` → group name → `cutting | stitching | packing | unknown`.
  - `po_checks(articles, rules, today)` → per article: `wh`, `fabric`, `cutting`, `stitching`, `packing`, `ex`, `state`, `alerts[]`; and per PO rollup: worst state, alert counts, ordered/cut/stitched/packed totals, EX date, PP age.
  - Rules and thresholds in one dict so they are easy to change.
- Extend `articles()` output (add fields, no breaking rename): `trim_stages`, `checks`, `state`, `alerts_preview`. Keep existing fields.
- New endpoint `GET /api/trims/po-tracker?basis=ex` (or `?month=YYYY-MM`) returning PO rollup + article checks. The existing `/api/trims/articles` stays as is.
- Tests: new `tests/test_engine_tracker.py` for each rule, worst-state rollup, EX overdue, shipped closes alerts, missing BOM.

### 5.2 Database (Supabase, Task repo migration)
- `ppc_trim_stage_rules` — trim group → stage (seeded from rules, editable by PPC).
- `ppc_po_alerts` — PO, identity, alert key, severity, first_seen, last_checked, acknowledged_by/at, resolved_at, reason. Unique open alert per (identity, alert key). RLS + RPC `ppc_sync_alerts(p_rows jsonb)` with role guard.
- `ppc_tracker_settings` — thresholds per buyer (optional; defaults in code).
- View `v_ppc_po_alerts_open` for reporting; extend SQL report to count open alerts per PO/month if needed.
- All created in one migration file, applied by the user in SQL Editor.

### 5.3 Frontend (Task repo)
- `frontend/src/production/tracker.ts` — pure functions that build PO checks from engine article fields as a fallback and the colour/state maps.
- `frontend/src/components/PoTrackerBoard.tsx` — board by month/week (EX date default, PP switch), KPI strip, PO table with 5 check columns + ageing + alert count, click PO → right drawer with per-article checks and alert history. Reuse patterns from `MonthWeekBoard`.
- New page `/po-tracker` ("PO control tower"): board + filters (month, week, buyer, state, alert type, search PO) + CSV export.
- `ReportsPage.tsx`: add the same board section and alert summary.
- `ImportPlanPage.tsx`: small "PO alerts" summary under Engine articles.
- `AgeingPage.tsx` / `WarehousePage.tsx` / `StagesPage.tsx` / `PackingPage.tsx` / `TrimsPage.tsx`: link each row to the PO in `/po-tracker` (deep link `?po=`).
- Alert sync: on live refresh, compute alerts and call `ppc_sync_alerts`. Notifications reuse `notifyEvent` for new breach alerts (once per identity+key+day).
- Tests: `tracker.test.ts` for every rule and rollup; page render test; typecheck; build.

## 6. Work order (phases)

| Phase | Work | Output |
|-------|------|--------|
| 0 | Confirm rules with user (section 7) | Signed rules |
| 1 | Engine `tracker.py` + fields + tests | Backend commit, Render deploy |
| 2 | Supabase migration: stage rules, alerts, settings | User runs SQL, tables live |
| 3 | `tracker.ts` + `PoTrackerBoard.tsx` + `/po-tracker` page | Board live in test |
| 4 | Wire Reports, ImportPlan, deep links from other pages | All pages linked |
| 5 | Alert persistence + notifications + history | Prior alerts working |
| 6 | Typecheck, unit tests, build, deploy, user browser check | Live |

Nothing is built before phase 0 is signed off.

## 7. Decisions needed before build

1. **Trim group → stage.** How do we know a trim belong to cutting, stitching or packing? Options: (a) keyword rules on the BOM trim name + editable table, (b) Master file has a stage column, (c) manual mapping only. Default: (a) with table.
2. **Fabric ready values.** Which values in meeting column 72 mean ready? Default: OK / READY / RECEIVED = ready, blank = unknown, else breach.
3. **Packing target.** Against PO qty (ordered) or against packed + balance (`packed_target`)? Default: ordered.
4. **Pace thresholds.** Behind by > 20 points = watch, > 35 = breach between PP and EX. Accept or give numbers.
5. **Alert owners.** Alerts go to which role/department — PPC only, or also WH / Cutting / Stores / Packing HOD by alert type? Default: PPC sees all; department HOD sees own type.
6. **Where alerts live.** Supabase (shared, history kept) — confirm. Engine stays stateless.
7. **Boards.** Keep the new board on `/po-tracker` only, or also inside Reports and Import Plan? Default: all three (compact in Import Plan).
