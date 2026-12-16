# Atlas Tasks

Production task management for PPC and factory departments: assign quantity-based tasks, report progress, and keep reminding and escalating until every task is complete.

See [OVERVIEW.md](OVERVIEW.md) for the product summary.

## Stack

- Frontend: Vite + React + TypeScript, Tailwind CSS v4, React Router, TanStack Query, Recharts
- Backend: Supabase (Postgres + RLS, Auth, Realtime, Edge Functions in TypeScript)
- Project ref: `cbilofenjsciqtxxmhhx`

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

- `ppc` – creates/assigns tasks, manages departments, users, calendar, escalation rules
- `management` – read-only visibility, receives escalations/mentions
- `member` – reports progress on their department's work

## Deployment

- Frontend: any static host (Vercel/Netlify) with the `VITE_*` env vars.
- Backend: already Supabase; push migrations and functions with the CLI commands above.
