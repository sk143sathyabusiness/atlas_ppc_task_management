# Phase 5: Live-update polish

## Goal

Make the four-file source pipeline feel trustworthy in day-to-day use: stale-source banners when `last_synced` ages past a threshold, reconnect UX when the engine or network drops, configurable poll intervals with backoff, and external-edit detection so PPC sees "file changed upstream, refresh to apply" instead of silently stale data.

## Scope check

**In:**
- Stale-source banner per slot: `last_synced` older than configurable threshold (default 15 min) → amber "stale" chip + banner
- Reconnect UX: poll failure → exponential backoff, visible "reconnecting…" state, auto-recovery without page reload
- Poll tuning: single shared poll loop across status + articles; interval configurable (default 60 s, user-adjustable 15 s / 60 s / 5 min); pause when tab hidden (`document.visibilitychange`)
- External-edit detection: engine sha256 version tuple changes between polls → banner "Meeting file changed upstream — Refresh to apply" + Refresh-all prominence
- Unit tests for all state machines; no new backend endpoints (uses existing `/api/sources/status`, `/api/trims/articles` version field)

**Out:**
- WebSocket / push (polling stays the transport)
- Drive/OneDrive webhook subscriptions (Google/MS push) — polling only
- Per-field diff UI of what changed upstream — banner + version only
- Notification emails of changes — Phase 9

**Decisions carried:**
- Q3: Drive/OneDrive tabs shipped in Phase 1 with basic 60 s poll — this phase hardens that poll into a production-grade loop
- Engine `version` tuple (4 sha256s) already in articles/status responses from Phase 1 — detection key

## Architecture

Consumes: Phase 1 `engineClient.ts` (`getStatuses`, `fetchArticles`, `refreshSources`), `SourceStatus.last_synced`/`last_error`, articles `version` tuple.
Produces: `src/production/liveUpdate.ts` state machine — consumed by ImportPlanPage and all later pages that show articles (Warehouse, Stages, Trims) via a shared hook.

```
useLiveUpdate(options)  (shared React hook)
  |
  +-- interval (configurable, visibility-aware)
  +-- poll: getStatuses + fetchArticles (single loop, not two timers)
  +-- failure -> backoff: 5s, 10s, 20s, ... cap 5min; state: "reconnecting"
  +-- success -> state: "live"; reset backoff
  +-- version tuple changed -> staleUpstream: true (banner)
  +-- last_synced age > threshold -> staleSources: Role[] (per-slot chips)
  |
  v
LiveBanner (stale upstream / reconnecting / live) + per-slot StaleChip
```

## File structure

**Atlas — `Task_management_application/frontend/`:**

| File | Action | Purpose |
|---|---|---|
| `src/production/liveUpdate.ts` | create | pure state machine: tick/fail/succeed/version-change inputs → banner states, backoff schedule |
| `src/hooks/useLiveUpdate.ts` | create | React hook wrapping the machine: timer, visibility, returns `{state, lastSynced, staleSources, staleUpstream, reconnecting, setInterval}` |
| `src/components/LiveBanner.tsx` | create | banner UI: live / reconnecting (with retry count) / upstream-changed (Refresh action) |
| `src/components/StaleChip.tsx` | create | per-slot chip: fresh / stale (age) / error |
| `src/pages/ImportPlanPage.tsx` | modify | replace inline `setInterval` with `useLiveUpdate`; render banner + chips; interval selector |
| `src/pages/{Warehouse,Stages,Trims}Page.tsx` | modify | consume shared `useLiveUpdate` (same banner, no per-page timers) |
| `tests/liveUpdate.test.ts` | create | state machine: backoff, version change, stale threshold, visibility pause |
| `tests/liveBanner.test.tsx` | create | banner rendering per state, Refresh click |

**Engine — no changes** (detection uses existing `version` + `last_synced`).

**Config (no code):** defaults in `liveUpdate.ts` constants; optional localStorage override for interval preference.

## TDD tasks

### Task 1: `liveUpdate.ts` state machine

1. Write `tests/liveUpdate.test.ts`:
   - `initial state is live with empty staleSources`
   - `tick with newer version tuple sets staleUpstream true`
   - `tick with same version leaves staleUpstream false`
   - `tick with last_synced older than threshold adds role to staleSources`
   - `tick with last_synced within threshold keeps staleSources empty`
   - `failure schedules backoff 5s, 10s, 20s, 40s, capped at 5min`
   - `success after failures resets backoff to base interval`
   - `failure sets state reconnecting; success sets live`
   - `visibility hidden pauses (no tick scheduled); visible resumes`
   - `manual refresh clears staleUpstream and staleSources`
2. Run `npm test` — fail.
3. Implement `src/production/liveUpdate.ts` as a framework-free reducer:
   ```ts
   export type LiveState = "live" | "reconnecting";
   export interface LiveSnapshot {
     state: LiveState;
     staleUpstream: boolean;
     staleSources: Role[];
     backoffMs: number | null;
     retryCount: number;
   }
   export function reduce(prev, event, now): LiveSnapshot;
   // events: {type:"tick", statuses, version, prevVersion, now}
   //         {type:"fail", now} | {type:"succeed", now}
   //         {type:"manual_refresh"} | {type:"visibility", hidden}
   export const STALE_AFTER_MS = 15 * 60_000;
   export const BASE_INTERVAL_MS = 60_000;
   export function nextBackoff(retryCount: number): number;
   ```
4. Run `npm test` — pass.

### Task 2: `useLiveUpdate` hook

1. Extend `tests/liveUpdate.test.ts` (or `tests/useLiveUpdate.test.tsx` with `renderHook`):
   - `hook polls getStatuses + fetchArticles on interval`
   - `hook stops on unmount`
   - `hook pauses when document hidden, resumes when visible`
   - `hook applies reduce() results to returned snapshot`
   - `hook exposes setInterval setter that restarts the timer`
   - `manual refresh triggers refreshSources then tick with fresh data`
2. Run `npm test` — fail.
3. Implement `src/hooks/useLiveUpdate.ts` wiring `engineClient` + reducer + `setInterval`/`visibilitychange`/cleanup.
4. Run `npm test` — pass.

### Task 3: LiveBanner + StaleChip components

1. Write `tests/liveBanner.test.tsx`:
   - `state live renders quiet/hidden banner (or "Live" chip)`
   - `state reconnecting renders "Reconnecting… attempt N"`
   - `staleUpstream renders "changed upstream" + Refresh button`
   - `Refresh button calls manual refresh`
   - `StaleChip shows age minutes when stale, hides when fresh`
   - `StaleChip shows error text when last_error present`
2. Run `npm test` — fail.
3. Implement `src/components/LiveBanner.tsx` + `src/components/StaleChip.tsx` (Tailwind only, lucide-react icons, currentColor, no emojis).
4. Run `npm test` — pass.

### Task 4: Wire pages to shared loop

1. Extend `tests/liveUpdate.test.ts` / page tests:
   - `ImportPlanPage uses useLiveUpdate (single poll loop, not inline setInterval)`
   - `interval selector offers 15s / 60s / 5m and persists choice`
   - `Warehouse/Stages/Trims pages import the same hook (no duplicate timers)`
   - `upstream banner appears on ImportPlanPage when version changes`
2. Run `npm test` — fail.
3. Refactor `ImportPlanPage.tsx`: remove Phase 1 inline `setInterval`; mount `LiveBanner` + per-slot `StaleChip`; add interval selector. Mount `LiveBanner` on the other three pages via the hook.
4. Run `npm test` + `npm run lint` + `npm run build` — pass.

### Task 5: Manual verification

1. Start engine + Atlas locally with real files (Phase 1 flow).
2. Let sit 16+ minutes without refresh → stale chips appear.
3. Kill engine → banner shows reconnecting with backoff; restart engine → auto-recovers to live without reload.
4. Replace a source file upstream (Drive link target or re-upload different meeting file to engine) → next poll shows upstream-changed banner; Refresh applies new version and clears banner.
5. Switch browser tab away 10 min → no polls while hidden (network tab); return → resumes.
6. `pytest -q`, `npm test`, `npm run lint`, `npm run build` — pass.

## Data contracts

### Events into reducer
```ts
type LiveEvent =
  | { type: "tick"; statuses: Record<Role, SourceStatus>; version: string[] | null; prevVersion: string[] | null; now: number }
  | { type: "fail"; now: number }
  | { type: "succeed"; now: number }
  | { type: "manual_refresh" }
  | { type: "visibility"; hidden: boolean };
```

### Snapshot out
```ts
{ state: "live" | "reconnecting"; staleUpstream: boolean; staleSources: Role[];
  backoffMs: number | null; retryCount: number }
```

### Constants
- `STALE_AFTER_MS = 900000` (15 min), `BASE_INTERVAL_MS = 60000`, backoff `5s * 2^n` cap `300000`.

## Acceptance checklist

- [ ] Single shared poll loop per page (no duplicate timers when navigating)
- [ ] Stale chips after 15 min without sync; clear after refresh
- [ ] Engine down → reconnecting banner with backoff; engine up → auto-recovery
- [ ] Upstream version change → banner; Refresh clears it and shows new data
- [ ] Hidden tab pauses polling; visible resumes
- [ ] Interval user-selectable (15s / 60s / 5m) and persisted
- [ ] `pytest -q`, `npm test`, `npm run lint`, `npm run build` pass

## Dependencies

Phase 1 (engineClient, SourceStatus, articles `version` tuple, ImportPlanPage poll baseline). Pages from Phases 2–4 consume the hook but do not block this phase if not yet built — wire the ones that exist.

## Refine at phase start

- Confirm articles/status responses both carry the 4-sha version tuple after Phase 1 (if status lacks it, extend engine one field — tiny additive change).
- Decide banner placement (top of page vs sticky header) against existing shell layout.
- Stale threshold default (15 min) — confirm with user against actual Drive/OneDrive sync cadence.
