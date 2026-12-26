# Phase 8: Task assignment

## Goal

Let PPC assign production tasks with a strict chain — department → factory → location → employee, with HOD fallback when no employee matches — queue them for PPC review before release, and make assignment idempotent so reimports never duplicate or reset progress on existing tasks.

## Scope check

**In:**
- Assignment model: task derived from an article + department (cutting/sewing/checking/trims/packing/warehouse) + resolved assignee via chain
- Resolution chain: `department → factory → location → employee`; if no employee matches location, fall back to department HOD
- PPC review gate: assignments created as `draft` → PPC reviews → `released`; only released tasks visible to assignees
- `/tasks` route: create/review/release list, assignee resolution preview, status filter
- Idempotency: same article + department key → update existing task (status/assignee), never duplicate; progress preserved across reimports
- Seed data: `staff` table (department, factory, location, role, is_hod) — needs Supabase migration

**Out:**
- Calendar/scheduling UI (existing production trips calendar stays as-is)
- Task completion workflow for assignees (future phase) — Phase 8 only creates/reviews/releases
- Notification of assignment — Phase 9
- Ageing-based auto-assignment — manual assignment only; ageing view feeds prioritisation visually

**Decisions carried (user-locked):**
- Assignment: department → factory → location → employee → HOD fallback; **PPC reviews before release**
- Reimports must not duplicate tasks/progress (idempotent by stable article key + department)
- Identity from Phase 1: stable article `id` is the task's `article_id` FK

## Architecture

Consumes: Phase 1 `articles()` stable ids; Phase 3 stages (which department is relevant); Phase 7 ageing (visual prioritisation on task list).
Produces: `tasks` table + `/tasks` UI — consumed by Phase 9 (assignment notifications).

```
PPC creates assignment (article_id, department, factory, location, employee_id?)
  -> server resolves employee via chain; no match -> department HOD
  -> task row: status=draft, assignee resolved, resolution_path recorded
PPC reviews draft list -> Release -> status=released
Reimport: INSERT ... ON CONFLICT (article_id, department) DO UPDATE
  (keeps status + progress; only refreshes article snapshot fields)
```

## File structure

**Atlas — `Task_management_application/`:**

| File | Action | Purpose |
|---|---|---|
| `backend/supabase/migrations/<ts>_tasks.sql` | create | `staff` + `tasks` tables, RLS, unique `(article_id, department)` |
| `frontend/src/production/tasks.ts` | create | typed client: `createAssignment`, `listTasks`, `releaseTask`, `resolveAssignee` |
| `frontend/src/production/resolve.ts` | pure | `resolveAssignee(chain, department, location)` → employee or HOD, with path |
| `frontend/src/pages/TasksPage.tsx` | create | draft/released lists, assignment form, resolution preview, release action |
| `frontend/src/pages/ImportPlanPage.tsx` | modify | summary strip: open tasks count + link `/tasks` |
| `frontend/src/App.tsx` | modify | register `/tasks` inside `RequireAuth` |
| `frontend/tests/resolve.test.ts` | create | chain rules + HOD fallback + path recording |
| `frontend/tests/tasksPage.test.tsx` | create | create → draft → release flow, idempotent re-create |
| `backend/` tests (if Worker functions added) | create | idempotent upsert, review gate |

**Engine — `Trims_automation/backend/`:** no changes (assignment lives in Atlas Supabase, not the Render engine).

## TDD tasks

### Task 1: Migration — staff + tasks tables

1. Write migration `tasks.sql`:
   ```sql
   staff(id uuid pk, name, department, factory, location, role, is_hod bool default false)
   tasks(
     id uuid pk default gen_random_uuid(),
     article_id text not null,
     department text not null,
     factory text, location text,
     assignee_id uuid references staff,
     resolution_path text,          -- "employee" | "hod_fallback" | "unresolved"
     status text not null default 'draft',  -- draft | released
     note text,
     created_by text, updated_by text,
     created_at, updated_at,
     unique(article_id, department)
   )
   ```
   RLS: authenticated read; write via existing `production_apply`-style service role pattern (or SECURITY DEFINER functions — follow existing migration conventions).
2. Apply migration (`npx supabase db push` or local `db reset` per repo convention).
3. Smoke: insert staff rows for one factory/location chain; insert task; re-insert same `(article_id, department)` → upsert not duplicate.

### Task 2: Resolution chain (pure)

1. Write `tests/resolve.test.ts`:
   - `employee at exact location wins → path "employee"`
   - `multiple employees at location → deterministic pick (lowest name) + path "employee"`
   - `no employee at location → department HOD (is_hod) → path "hod_fallback"`
   - `no HOD for department → path "unresolved", assignee null`
   - `employee exists at location but wrong department → ignored (chain is department-scoped)`
   - `resolution_path recorded for audit`
2. Run `npm test` — fail.
3. Implement `src/production/resolve.ts`.
4. Run `npm test` — pass.

### Task 3: Idempotent assignment API

1. Write tests (client + DB):
   - `createAssignment twice for same article+department updates, not duplicates`
   - `existing released task keeps status on re-create` (progress not reset)
   - `draft task assignee re-resolved if location staff changed`
   - `missing article_id or department → 422`
   - `release transitions draft → released only`
   - `released task cannot be re-created as draft`
2. Run tests — fail.
3. Implement Worker/Supabase path: `createAssignment` uses upsert on `(article_id, department)`; `releaseTask` guarded update.
4. Run tests — pass.

### Task 4: TasksPage UI

1. Write `tests/tasksPage.test.tsx`:
   - `renders two tabs/lists: Drafts (awaiting review) | Released`
   - `assignment form: article select (from fetchArticles), department, factory, location, employee`
   - `resolution preview shows chosen assignee + path ("via HOD fallback" when applicable)`
   - `submit creates draft; appears in Drafts`
   - `Release button on draft → moves to Released`
   - `re-submitting same article+department shows "updated" not a second row`
   - `uses fetchArticles + listTasks`
2. Run `npm test` — fail.
3. Implement `src/pages/TasksPage.tsx`; register `/tasks` in `App.tsx` (new route only).
4. Wire ImportPlanPage: open-draft count + link "View tasks → /tasks".
5. Run `npm test` + `npm run lint` + `npm run build` — pass.

### Task 5: Idempotency against reimport (integration)

1. Manual/scripted: import four files → create 3 assignments (2 released, 1 draft) → reimport all four files →
   - task count unchanged; released still released; progress/note intact
   - draft still draft
2. Verify unique constraint blocks duplicates under concurrent double-click.
3. `pytest -q`, `npm test`, `npm run lint`, `npm run build` — pass.

## Data contracts

### Staff row
```ts
{ id, name, department: "cutting"|"sewing"|"checking"|"trims"|"packing"|"warehouse",
  factory, location, role, is_hod }
```

### Task row
```ts
{ id, article_id, department, factory, location,
  assignee_id, assignee_name?, resolution_path: "employee"|"hod_fallback"|"unresolved",
  status: "draft"|"released", note, created_by, updated_by, updated_at }
```

### Client API (`src/production/tasks.ts`)
```ts
createAssignment({article_id, department, factory, location, employee_id?, note?}) → Task
listTasks({status?}) → Task[]
releaseTask(id) → Task
resolveAssignee(staff[], department, location) → {employee|null, path}
```

### Routes
- `GET /tasks` (authenticated shell)

## Acceptance checklist

- [ ] Chain resolves department → factory → location → employee; HOD fallback works
- [ ] Resolution path visible to PPC before release
- [ ] Draft → PPC review → Release gate enforced
- [ ] Reassign/re-create is idempotent; unique `(article_id, department)`
- [ ] Reimport of any file never duplicates tasks or resets released status/progress
- [ ] `pytest -q`, `npm test`, `npm run lint`, `npm run build` pass

## Dependencies

Phase 1 (stable article ids, ImportPlanPage). Phase 3 (department context from stages). Phase 7 (ageing shown as sort/priority hint on task list — optional polish within phase).

## Refine at phase start

- Confirm department enum values against stage names from Phase 3.
- Confirm staff seeding source (user provides CSV? manual entry UI in phase? — likely small admin entry form or seed SQL).
- Confirm whether factory/location come from article data (meeting cols) or are chosen manually at assignment time.
- RLS/write path: follow existing `production_apply` service-role convention vs new SECURITY DEFINER function — pick one in Task 1.
