# Atlas Tasks

Production task management for PPC and factory departments: assign quantity-based tasks, report progress, and keep reminding and escalating until every task is complete.

See [OVERVIEW.md](OVERVIEW.md) for the product summary.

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

## Roles

Hierarchy: `master_admin` > `admin` > `ppc` > `management` / `hod` / `member`.

- `master_admin` – full control over everything, including removing users
- `admin` – approves accounts, assigns roles, manages people
- `ppc` – creates/assigns tasks, manages departments, calendar, escalation rules
- `management` – oversight across departments, receives escalations
- `hod` – leads one department; new tasks are routed to them first
- `member` – works on tasks and reports progress

Beyond the role defaults, individual rights can be granted per person on the
Rights page (Admin → Rights).

## Deployment

- Frontend: any static host (Vercel/Netlify) with the `VITE_*` env vars.
- Backend: already Supabase; push migrations and functions with the CLI commands above.
