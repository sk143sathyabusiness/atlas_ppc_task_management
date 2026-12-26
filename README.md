# Atlas Tasks

Production task management for PPC and factory departments: assign quantity-based tasks, report progress, and keep reminding and escalating until every task is complete.

See [OVERVIEW.md](OVERVIEW.md) for the product summary.


## PPC phases (local)

Routes: `/import-plan` (4-file import), `/warehouse`, `/stages`, `/trims`, `/packing`, `/ageing`, `/tasks`, `/reports`.

Frontend env (`frontend/.env`): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_ENGINE_API_URL` (Trims engine, e.g. `http://localhost:8000`), optional `VITE_ENGINE_API_KEY`.

Backend (Trims engine): run from `Trims_automation/backend` with `python -m pytest -q` and `uvicorn app.main:app --reload`. Engine auth headers: `X-Atlas-User` (required), optional `X-Atlas-Key`.

Supabase migrations (pending apply/verify): `backend/supabase/migrations/20261226090000_ppc_assignments.sql`, `20261226093000_ppc_notifications.sql`. Notifications are log-only when no provider is configured.

Gates: backend `python -m pytest -q`; frontend `npm test` and `npm run build`.
## Stack

- Frontend: Vite + React + TypeScript, Tailwind CSS v4, React Router, TanStack Query, Recharts
- Backend: Supabase (Postgres + RLS, Auth, Realtime, Edge Functions in TypeScript)
- Project ref: `cbilofenjsciqtxxmhhx`

## Workflow

### Task lifecycle

```mermaid
flowchart TD
  A["PPC / Admin / Master admin creates a task"] --> B["Assign it to a department"]
  B --> C{"Department has an HOD?"}
  C -- yes --> D["HOD is notified"]
  C -- no --> E["All department members are notified"]
  D --> F["Department works on it"]
  E --> F
  F --> G["HOD / member reports progress"]
  G --> H["Done quantity rolls up against the target"]
  H --> I{"done >= quantity?"}
  I -- yes --> J["Task completed"]
  I -- no --> K["Hourly reminder cron"]
  K --> L{"Escalation rule matches? overdue / no progress / behind plan"}
  L -- yes --> M["Escalation sent to management and the creator"]
  L -- no --> G
  M --> G
```

### Account and access flow

```mermaid
flowchart TD
  S["Sign up or invite"] --> P{"Invited by a manager?"}
  P -- yes --> A["Approved automatically"]
  P -- no --> W["Pending approval"]
  W --> AD{"Admin approves?"}
  AD -- yes --> A
  AD -- no --> X["Suspended"]
  A --> R["Role: master admin / admin / PPC / management / HOD / member"]
  R --> DEF["Role gives its default rights"]
  DEF --> GRANT["Admin / PPC / management can grant extra rights on the Rights page"]
  GRANT --> ACC["admin.access unlocks the Admin area"]
  GRANT --> ACT["Granted rights unlock their actions everywhere"]
```

### Role hierarchy

```mermaid
flowchart LR
  MA["Master admin"] --> A["Admin"]
  A --> P["PPC manager"]
  P --> M["Management / HOD / Member"]
```

## Project layout

```
src/
  lib/            supabase client, types, workday + forecast math, realtime
  hooks/          data hooks (tasks, departments, profiles, notifications, ...)
  components/     UI pieces (task table/form, progress editor, bell, popup, ...)
  pages/          routes (dashboard, task detail, insights, admin/*)
supabase/
  migrations/     SQL migrations (schema, triggers, RLS, notification triggers)
  functions/      Edge Functions: invite-user, morning-digest, reminder-cron, escalation-cron
tests/            Vitest unit tests (workday, forecast)
```

## Local development

```bash
npm install
npm run dev       # http://localhost:5173
npm test          # unit tests
npm run build     # type-check + production build
```

End-to-end (real browser, Playwright):

```bash
$env:SUPABASE_SERVICE_KEY = '<service role key>'   # needed to seed/cleanup test data
npm run e2e
```

Environment (`.env`, gitignored):

```
VITE_SUPABASE_URL=https://<ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key>
VITE_TZ=Asia/Kolkata
```

## Supabase setup (linked project)

```bash
supabase link --project-ref cbilofenjsciqtxxmhhx
supabase db push --remote          # apply migrations
supabase functions deploy         # deploy Edge Functions
```

### Function secrets (SMTP + app config)

```bash
supabase secrets set SMTP_HOST=smtp.gmail.com SMTP_PORT=465 \
  SMTP_USER=<gmail address> SMTP_PASS=<google app password> \
  SMTP_FROM="Atlas Tasks <gmail address>" SITE_URL=https://<your-app-url>
```

### Auth (dashboard)

- Auth → Email: enable email OTP/magic link; configure SMTP with the Gmail account.
- Auth → Providers → Google: enable with the Google Client ID / Secret.

### Scheduled functions

In the dashboard (Edge Functions → Schedules) create:

| Function | Cron | Purpose |
| --- | --- | --- |
| `morning-digest` | `30 8 * * 1-5` (Asia/Kolkata) | daily email/in-app digest |
| `reminder-cron` | `0 * * * *` | hourly reminders until complete |
| `escalation-cron` | `15 * * * *` | overdue / stalled / behind-plan escalations |

Cron calls must send the service role key as the `Authorization` header; the functions reject anything else.

## Roles and access roadmap

Hierarchy: `master_admin` > `admin` > `ppc` > `management` / `hod` / `member`.

### 1. Roles are the baseline

Every role comes with default rights. Master admin always holds everything.

| Role | Typical job | Default rights |
| --- | --- | --- |
| `master_admin` | Owner | Everything, including removing people |
| `admin` | Account control | All task/department/calendar/escalation/logs/rights rights, adds & approves people, changes roles |
| `ppc` | Planning team | Creates/edits/cancels tasks, adds people, assigns departments |
| `management` | Oversight | Enters Admin, approves accounts, manages rights, receives escalations |
| `hod` | Department head | Adds members to their own department, reports progress; gets new-task notifications first |
| `member` | Production team | Reports progress, mentions people |

### 2. Rights are per-person extras

- Admin → **Rights** grants extra rights on top of a role (drag a chip onto a person, or select-then-click).
- Grants are **additive**: the role baseline stays; you cannot take a role right away by revoking.
- To reduce someone's access: change their role, suspend them, or don't grant more.
- The two most sensitive rights (`Remove users`, `Manage rights`) can only be granted by a master admin.

### 3. Which right opens which Admin page

| Admin page | Needs |
| --- | --- |
| Overview, Activity, Archive | `admin.access` |
| Users | any people right (`Add people`, `Approve accounts`, `Change roles`, `Assign departments`, `Remove people`) |
| Departments | `Manage departments` |
| Calendar | `Manage calendar` |
| Escalation | `Manage escalation` |
| Logs | `View logs` |
| Rights | `Manage rights` |

People with people rights but no `admin.access` see the same user management on
the **People** page in the top bar instead of the Admin area.

### 4. Managing people

| Action | Right | Default holders | Limits |
| --- | --- | --- | --- |
| Add a person | `users.add` | master admin, admin, PPC, HOD | HOD: own department, member role only · PPC: HOD/member · Admin: any role |
| Approve / reject / suspend | `users.approve` | master admin, admin, management | People added by non-approvers are `pending` until approved |
| Change a role | `users.role` | master admin, admin | |
| Assign a department | `users.department` | master admin, admin, PPC | |
| Remove a person | `users.remove` | master admin only | |

### 5. Task flow

- PPC (or admin) creates a task and picks the **department** - the department's
  **HOD** is notified; if the department has no HOD, all its members are.
- The HOD's team does the entry: every progress report is recorded with the
  reporter's name (task history + "last entry by" line + notification text).
- Reminders and escalations continue until the reported quantity reaches the target.
- Departments marked **team only** (like PPC) never receive tasks.

### 6. Where to click

- Add a person: **People** (PPC/HOD) or **Admin → Users** (admins) - or the **Add person** button on Rights.
- Grant rights or pages: **Admin → Rights** → per-person card, `Pages` row for page access, `Granted` row for individual rights.
- Approve someone: **Admin → Users → Waiting for approval**.
- See what was sent where: **Admin → Logs** (dispatch channels + audit trail).


## Deployment

- Frontend: any static host (Vercel/Netlify) with the `VITE_*` env vars.
- Backend: already Supabase; push migrations and functions with the CLI commands above.
