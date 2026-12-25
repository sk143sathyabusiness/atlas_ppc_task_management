# Atlas Tasks: production by PO, design, process and trip

## What PPC and the floor should see

Start with buyer and PO number. Expand a PO into design number and design name, then product, article, size and colour. Each article shows the processes involved, quantities, plan dates, trips and responsible people. Each trip allocation has a task for each applicable process step. Search by either design field, PO, article or trip; filter by process, factory, location, owner, HOD, status, week and ageing. Carry the same identifying fields into task details, handovers, reminders and delay reports.

Example: PO 00127 has D01 Jasmine (600 pcs) and D02 Lotus (400 pcs). A 300-piece issue covering 200 Jasmine and 100 Lotus creates two allocations under one trip. Cutting 150 Jasmine changes D01 only. If sewing confirms 120, it can process 120; the other 30 are either still at cutting or in transit, according to the dispatch record. PO totals stay 1,000 ordered and 300 issued, regardless of the number of tasks.

## Inputs and matching

In the existing Atlas import flow, let PPC preview the Meeting File and Factory Plan together. Read locally with the existing spreadsheet library, enforce 25 MB per file, validate headers and preserve workbook, sheet, row and import revision for audit. Use Meeting File Sheet1, row 2 headers, RUNNING records. Give a reason for each skipped, invalid, unmatched or ambiguous record.

| Meeting columns | Meaning |
| --- | --- |
| A, B, K, L | PP meeting date, status, buyer number and ORDER NO (PO reference) |
| F, G, EV, EX, EY, EZ | Ex-factory deadline, shipment date, shipped quantity, actual shipped date, goods ready quantity and goods ready date |
| M, N, O, P, Q, R, T | Design number, design name, product, size, colour, PO quantity and article |
| U, AN, CV, DV, EH | Process code, before/after value-added process names, filling and vacuum indicators |
| W, AC, AG, BU, BV | Weaving received, process received, FDFP received, fabric status and actual date |
| BZ, CA, CB | Sewing and packing accessories information and trims commitment date |
| BT, BB, BC, BD | Warehouse planning quantity, commitment, actual issue date and issued quantity |
| FB, BQ, CN, DN | Factory, cutting, sewing and packing locations |
| BM, CG, DL, EJ | Cutting, sewing, checking/packing and packing commitment references |
| BR, CI, DU, EK | Reported cut, stitched, checked and packed quantities |

Read PO and design numbers as identifiers, retaining displayed leading zeros and original spelling. Compare normalized whitespace and case. Keep design number and name separate. Match buyer and PO first, then use the available design, product, article, size, colour and process fields. Conflicting identifiers or multiple candidates require PPC selection or an explicit quantity split. PPC can resolve missing identifiers with an audited mapping. Preserve distinct confirmed line IDs across edits and reimports; neither row position, quantity nor task title establishes identity. A rename or corrected field must not silently create another line.

The bundled sample through row 15,000 contains 3,042 running rows with an order number. Of 498 raw buyer/order pairs, 386 have multiple design number/name combinations. Even including product, size, colour, article and process leaves 76 repeated key groups. Show these together for PPC to distinguish duplicate, separate line or separate issue. Count each confirmed order line once. Preserve plan sheet, line/block, dates and scheduled amounts separately from order totals; repeated schedule days and daily capacity targets do not increase demand. Show unmatched factory plan lines and meeting articles in the reconciliation queue.

## Process route and quantities

Keep the exact source process text, including compound values such as `FDFP+C`. A route mapping defines which ordered steps apply, including cutting, sewing and packing and any required additional steps such as embroidery, checking, filling or vacuum packing. Show PPC the proposed route, location and quantity for each step before release. Unknown codes require mapping or explicit confirmation as informational. Do not infer process order from punctuation or treat `N/A` as work. Keep a snapshot of the confirmed route per allocation; changes to future mappings do not rewrite past work.

Each process has its own target, confirmed receipts, completed, dispatched, awaiting receipt and outstanding quantities. Default the core steps to the allocation quantity in pieces. Split an allocation explicitly when only some pieces need an extra process. Treat raw fabric metres and finished pieces as distinct units; PPC must resolve incompatible units before release. Existing positive integer task quantities represent pieces. Keep original workbook quantities and units for review. Show blanks as unknown, preserve numeric zero, reject date-valued quantities and flag overages. Imported production figures are reconciliation references: PPC must map existing work to opening balances per allocation before it affects live progress. Never add repeated snapshots to progress.

## PO and design production report

Give PPC one summary per buyer, PO, design and ex-factory deadline. Under each summary, list its article, process, trip, location and owner breakdown. Keep split deadlines separate and reconcile their allocated demand to the line before combining. Show today's date, PP ageing, days left to ex-factory, time used, most urgent open issue and next action. For each milestone show quantity, unit, percentage against PO, balance against PO, due date, actual date and timing status. Expose the underlying allocation and latest evidence date. Include orders still awaiting their first issue.

| Milestone | Quantity and comparison |
| --- | --- |
| Fabric | Show W, AC and AG individually. Use the applicable receipt for the confirmed route as the fabric milestone; ask PPC if the source is ambiguous. Show fabric status and date alongside it. |
| Warehouse | Show BT planning quantity, cumulative confirmed issue and cutting receipt separately. Show PO still to issue and material dispatched but awaiting cutting receipt. BT is not an independent stock count. |
| Cutting, stitching and packing | For each, show confirmed input, completed, dispatched, completed / PO, PO remaining, released target remaining and work received but unfinished. Show stitching under the same process identity as sewing. |
| Trims | Show the required items, quantity evidence, coverage and shortages separately for each applicable process, at both PO and released-trip scope. |
| Ex-factory | Show packed, confirmed ready and actual dispatch quantities separately, with quantity still due against that deadline. |

In the sample, 2,600 BT formulas refer directly to W, AC or AG. Never sum these milestones. For a common piece basis, PO coverage = milestone quantity / scope's ordered quantity. PO balance = ordered minus milestone, showing any excess separately. Distinguish progress against a released target from coverage of the whole order. A trip at 100% can still leave PO demand. For optional processes also show the applicable target. Aggregate by summing distinct allocated quantities before division. Unknown or incomplete quantities, missing conversions and nonpositive denominators produce an explicit reason instead of an invented percentage. For fabric in metres show actual metres, required metres and remaining metres using confirmed consumption per design, size and unit. Show a piece equivalent only with this conversion, rounding usable whole pieces down.

### Trims evidence and ownership

Use the matching article's bill of materials (BOM) and Trims report to establish requirements, reported readiness and commitments. Accept the Trims report as an optional snapshot identified by revision and source date; allow Stores to supply confirmed item records in Atlas. Match to the confirmed line and process; send uncertain matches to PPC. Preserve the reported plan code: R reports sewing and packing achieved, SWR only sewing, NR neither and NA not applicable. These are status signals only. Confirm cutting requirements independently. Missing data is **quantity unverified**; show who must confirm it. Do not infer stock from warehouse fabric, accessories dates, or a status code.

For each mandatory item, calculate required units from the relevant quantity and confirmed consumption rate. Show required, issued, reserved, received at line, balance, unit, promised date and contact. Physical shortage = max(0, required minus confirmed receipts). Outstanding reservations and issued items that are still in transit are not receipts. Deduplicate by transaction reference and allocate shared supplies once. For each stage, the least-covered mandatory item determines cumulative piece coverage: take the minimum whole-piece equivalent of confirmed receipts divided by consumption for each required item, capped at the relevant demand. Require a complete set of confirmed inputs to claim full readiness. Already consumed units count towards cumulative coverage only, not available stock. Do not combine different trim units or reuse PO-wide inventory across trips.

Send unverified line receipts to Stores, supplier delays to Purchase, approval holds to Merchandising and unresolved matches to PPC. Follow the existing user/HOD routing. Record the affected stage and quantity without assuming that all pending production is caused by a material shortage.

## Release and reconciliation

Use BT for planning. BD or a PPC-confirmed manual issue authorizes release. Keep a warehouse issue record with a stable trip ID, issue time, mode, source reference, quantities, confirmed allocations and actor. Remember the PPC-selected mode per source. Preview its impact before applying changes.

| Mode | Rule |
| --- | --- |
| Cumulative (suggested) | Establish the first balance with PPC. Compare each new total with the last accepted balance at the same article scope. Reconcile previously unlinked manual issues first. Only the remaining positive difference can create work. PPC can split a difference covering multiple physical trips. |
| Latest issue overwrites a cell | Require a distinct issue reference or explicit PPC confirmation for a new event. Identical amounts on the same date may be separate trips. |
| One row per issue | Match by stable issue reference and line. Resolve missing or conflicting references in the preview. Reordering rows must not create work. |
| Manual | PPC records the confirmed quantity, date and source of confirmation and allocates it to the relevant lines. Later BD data links to these same issues. |

Blank BD creates a visible request for warehouse confirmation. Do not automatically release BT. Manual confirmation resolves the request for the confirmed amount only. A later matching BD links the issue without releasing it again. Unchanged imports are safe to repeat. A missing row, blank, falling balance, stale snapshot, conflicting allocation, changed import mode or excess quantity requires review before changing affected work. Confirming a correction records its reason and actor and preserves completed history. Hold new release for unresolved lines. Report warehouse availability discrepancies separately.

Calculate balances before every release. The sum allocated from a trip cannot exceed its confirmed issue. For each order line, new allocations cannot exceed its PO quantity minus previously released allocations. When a single PO quantity is repeated across process rows, allocate that demand once across confirmed lines. Group totals by unit. Show unreleased demand, target minus completed for each process, dispatched minus received per handover, and packed divided by ordered for overall completion. For a process used by only part of an order, calculate progress against just its assigned quantity. Count each physical piece once at the final packing step.

## Handover, ownership and accountability

Create linked tasks on release. Show downstream work as awaiting receipt until material arrives. Each partial dispatch references a source and destination step within the same allocation. Receivers confirm full or partial receipt. Record discrepancies, owner and timestamps. Limit cumulative completion to confirmed receipts and target; limit dispatch to completion and receipt to dispatched quantity. Apply the same receipt rule at cutting against warehouse release. Separate completion of production from outstanding transfers. Track remaining work and material in transit independently.

Find the responsible user by department, factory and location. Fall back to the department HOD; if no unique active owner exists, ask PPC to assign. Keep the HOD informed. Record PPC overrides. For each dependency show what is needed, quantity, who owes it, requester, due date, waiting since, response and resolution. Route follow-ups to the supplier of the missing input. Use existing reminder and escalation settings, suppress duplicate notifications, and expose overdue commitments alongside blockers. A delay alone does not establish fault.

## Dates and ageing

Import the applicable commitment as the initial date. Keep DL as checking/packing reference and prefer EJ for the packing-specific proposal when available. The HOD or responsible person confirms the date or revises it with a mandatory reason. No PPC approval is required. Without a date, request one from the owner. Preserve initial, first-confirmed and current dates, author, timestamp and every revision. Show subsequent workbook changes for reconciliation. Never move a historical promise forward to the import date.

Use local calendar days in Asia/Kolkata. Show PP age from A and assignment age from assignment to completion or today. For an open PO show the oldest open line age with drill-down to each line. A missing meeting date is a visible data request; 255 sampled rows lacked A. Track waiting time from request to resolution and handover time from dispatch to receipt per portion. Open portions continue ageing. Show overdue days against the current confirmed date, floored at zero, and variance against the original date. A due date is overdue the following day. Freeze completion results at actual completion; retain prior breaches across revisions. Show pending confirmations explicitly, including the initial target when present. Do not add overlapping waits or reset PP age when a trip is created, reassigned or revised.

### Timing from PP meeting to ex-factory

- Calculate each deadline separately. For an open line, today's PP age = local today minus A; time available = F minus A; days remaining = F minus today. Show a negative remainder as days past due. Time used = PP age / time available when the interval is positive. A future PP date or F before A needs review. For same-day PP and ex-factory show the deadline without a percentage. Missing A leaves ex-factory alerts active; missing F leaves commitment alerts active. Never substitute shipment G or an upload date for F or A.
- Each stage shows its commitment lead time from PP, and actual completion versus the confirmed commitment. Completed by its due date means on time; later means completed late by the difference in days. Open work shows days left, due today or overdue. Flag a stage commitment beyond F even if its own date has not passed. Show actual versus cumulative dated plan quantities where allocation is reliable. A lower packed percentage than time used is context, not proof of a missed plan.

### Three separate ex-factory results (confirmed 25 December 2026)

For each deadline allocation, report three milestones side by side. Each has its own owner, target, confirmed quantity, outstanding quantity, actual date, PP age, variance from commitment, variance from F and alert. Keep separate outcomes even when they fall on the same day.

| Milestone | Due date | Evidence and follow-up |
| --- | --- | --- |
| Packing complete | Confirmed packing commitment (EJ or DL proposal) | Packing owner confirms completed units and completion time; reconcile EK. EJ is a commitment, not proof of completion. |
| Goods ready for dispatch | Separate readiness commitment from the responsible person or HOD | Readiness owner confirms released goods after required checks. Reconcile EY quantity and EZ actual date. Both were blank across the 3,042 sampled rows, so allow direct confirmation with a reference. |
| Physically dispatched | Ex-factory date F; show any internal dispatch commitment alongside it | Dispatch owner confirms factory departures with quantities, dates and references. Reconcile EV and EX only when they identify departure for this allocation. |

Count each confirmed portion once per milestone. Full completion occurs on the date cumulative confirmed units reach the deadline allocation. Freeze that milestone's PP age and lateness then; keep the other clocks independent. Track the quantity achieved by F and the late balance for each milestone. For incomplete milestones show remaining units and open overdue days. Compare each result to F even if a separate commitment is missing. Ask the owner for missing dates or evidence; mark the corresponding timing result unverified until supplied. Flag inconsistent totals or sequence for reconciliation rather than inventing missing events.

Route each alert to its milestone owner, escalating under the rules below. Acknowledging or completing one milestone does not close another. Keep an open deadline warning for unverified departure, without asserting a shipment was late. Overall PP age runs until full departure. At PO level show all three results and the highest open priority, counting order demand once.

## Priority alerts and follow-up

Use calculated alert severity alongside PPC's manual priority. The following proposed thresholds are configurable. Evaluate at the affected line, trip and process, including missing-input requests. Roll the highest active severity up to design and PO, retaining all contributing reasons. Sort ties by earliest ex-factory date, then longest wait. Never combine overlapping shortages into a total at risk.

| Alert | Proposed trigger | Notify |
| --- | --- | --- |
| P1 Critical | An unconfirmed or outstanding ex-factory balance is due within two calendar days or past due, or a confirmed required step is committed beyond F | Responsible owner, relevant HOD and PPC immediately; include management for a missed deadline per escalation rules |
| P2 High | Open confirmed commitment overdue, verified shortage blocking scheduled work, missed dated plan quantity, or open ex-factory balance due in three to five days | Action owner and HOD; include PPC in the daily review |
| P3 Follow-up | Confirmation or key evidence missing, dependency outstanding, or an open commitment due today or tomorrow | Person who can provide the input; HOD fallback |

Show the reason, current date, PO, design number/name, article, trip if applicable, process, affected quantity and unit, PP age, relevant commitment and variance, ex-factory countdown, blocker, responsible person and requested action. Recalculate when evidence changes and at local day rollover. Notify in Atlas on first trigger, escalation or change of owner; use the configured email reminder schedule for unresolved issues. Keep one open alert per underlying issue and deadline scope, consolidating recipient lists and repeated imports. Track acknowledgement separately from resolution. Close on evidence of resolution and retain the history. On-time completed work receives no open delay alert.

### Worked example (illustrative, 24 December 2026)

PO-001 / D101 Jasmine: 5,000 pieces ordered, PP meeting 1 December, ex-factory 26 December. Age 23 days; 23 of 25 days used (92%); two days left. Fabric equivalent 4,500 pcs (90%); BT 4,500 (90%); issued 3,000 (60%); cut 2,500 (50%); stitched 2,000 (40%); packed 1,500 (30%). Packing balance is 3,500 against the PO and 1,500 against the released target. Sewing committed for 22 December is two days late on the released balance of 1,000. At one label per piece, 2,200 labels confirmed received leaves 800 due for the trip and 2,800 for the PO if there are no other receipts. With departure outstanding, raise P1 for the deadline. Show the sewing delay and the label request separately, with their respective owners.

## Atlas integration and verification

Extend Atlas Tasks and Supabase. Persist import revisions and resolutions, lines, plan links, routes, issues, allocations, task links, transfers, dependencies and commitment events. Also retain deadline allocations, fabric and trim evidence, dispatch confirmations and alert history. Store source, unit, scope, timestamp and confirmer for each manual quantity. Keep one Atlas task per allocation and route step, uniquely keyed by allocation and step occurrence. Reuse profiles, departments, task progress and notifications. Use production-specific reporting rather than the generic task creation age. Preserve ordinary task behaviour. Reconcile pre-existing plan tasks before generating overlapping production work.

Enforce permissions and quantities in Postgres using row policies and transactional operations with stable request IDs. Lock affected balances, validate before writing and roll back failed releases together. Enforce production constraints even through legacy progress, task edit and revoke paths. Limit imports and overrides to authorized PPC/admin users, reporting and commitments to the assigned user or relevant HOD, receipts to the receiving side, and management viewing to permitted scope. Keep audit history available to authorized reviewers.

Acceptance checks:

- For 1,000 pieces due out 26 December, packing promised and completed 23 December is on time. Readiness promised 24 December and completed 25 December is one day late internally but before F. With 800 dispatched on 26 December and 200 on 27 December, dispatch is one day late on the final 200 only. Verify independent alerts, frozen ages and one 1,000-piece PO total. Repeat with missing EY/EZ: request readiness confirmation without changing confirmed departure evidence.
- Check the 24 December example, including 92% time used, 30% packed, two days left and two days overdue for sewing. Verify BT linked to fabric is not counted twice. Test multiple trim rates, partial receipts, missing units, unverified quantities and allocation across trips.
- Verify P1/P2/P3 boundaries at 2/3 and 5/6 days, missing PP date, same-day deadlines, early, on-time, partial and late departures, stale evidence, escalation, reassignment and duplicate import suppression. Ensure each recipient sees only authorized details.
- Run the example with two designs, shared names across POs, leading zeros, repeated plan dates, duplicate article signatures, unrecognized process codes and a split route. Verify every level reconciles without adding stages together.
- Exercise all four release modes, blank BD, 3,000 to 7,000 cumulative growth, manual reconciliation, same-day equal trips, reuploads, out-of-order imports, corrections and concurrent confirmations.
- Exercise partial receipt, in-transit balances, blocked work, role boundaries, HOD fallback, missing owners and PPC overrides. Reject excess progress even through existing task endpoints.
- Verify original and revised promises, missing dates, overdue boundaries, completion, overlapping blockers and unchanged PP age after reimport. Verify reminders target the right owner once.
- Check the complete import-to-packing flow in a browser with representative roles and synthetic data, including search by PO, design number, design name and process. Regression-check ordinary task creation and reporting.
