# Project Overview

**Name:** Task Management Application (Atlas / PPC)
**Status:** In development
**Created:** 2026-12-16

---

## What is this?

A task management web application for a manufacturing environment. **PPC (Production Planning & Control)** assigns production tasks to factory **departments** with a target quantity (in pieces/units). Departments report progress against that quantity, and the system keeps pinging people until every task is actually complete.

Example task: *"Cut 500 pcs of Style X"* → assigned to Cutting department.

---

## Who uses it

| Role | Can do |
| --- | --- |
| `ppc` | Create / edit / assign tasks, manage departments, users, calendar, escalation rules |
| `management` | See everything, receive escalations and @mentions |
| `member` | See all tasks, report progress on assigned work |

All authenticated users can see all tasks (single-factory visibility). Only PPC writes task assignments.

Users are added by PPC through an **email invite**.

---

## Core features

1. **Task assignment** — task = one department + one quantity + style reference, priority (1 = highest), planned start/end dates.
2. **Partial progress** — departments report units done (e.g. 300/500). The task's `done` count is maintained by a database trigger; it auto-completes when `done >= quantity`.
3. **Notifications** (in-app + email):
   - Bell + toasts in the app
   - One **daily popup** listing incomplete assigned tasks (acknowledged once per day)
   - **Morning email digest** on workdays
   - **Hourly reminders** that keep firing every workday until the task is complete
4. **Escalation** (plan-aware) — if a task is overdue, has no progress for N workdays, or is behind the plan rate, notify the PPC creator and tagged management.
5. **Working calendar** — weekends, holidays and extra workdays are respected by due dates, digests and reminders.
6. **@mentions** — tag management people on a task; they get notified.
7. **Predictions** (no ML, pure math on velocity):
   - At-risk / likely-late tasks
   - Department workload peaks vs daily capacity
   - Finish-date ETA per task

---

## Architecture

```
┌─────────────────┐        ┌──────────────────────────────────────┐
│  Vite + React   │  HTTPS │  Supabase (project: task management  │
│  SPA (frontend) │ ─────► │  system, region ap-southeast-1)      │
│  Tailwind       │        │  ┌────────┬─────────┬──────────────┐ │
│  React Router   │        │  │ Postgres│ Auth     │ Realtime     │ │
│  TanStack Query │        │  │ + RLS   │ (OTP /   │ (bell/toasts)│ │
│  supabase-js    │        │  │         │ Google)  │              │ │
└─────────────────┘        │  └────────┴─────────┴──────────────┘ │
                           │  Edge Functions (scheduled):         │
                           │   digest · reminders · escalation ·  │
                           │   forecast · invite                  │
                           └──────────────────────────────────────┘
```

- **Frontend:** Vite + React 18/19 + TypeScript, Tailwind CSS, React Router, TanStack Query, Recharts, `@supabase/supabase-js`.
- **Backend:** Supabase only (Postgres, Auth, Row-Level Security, Realtime, Edge Functions in TypeScript).
- **Project ref:** `cbilofenjsciqtxxmhhx` (`https://cbilofenjsciqtxxmhhx.supabase.co`).

---

## Notification / email setup

- **Email:** Supabase SMTP configured with the company Gmail account (mail id + Google app password). Auth emails (magic link / OTP) go out through Supabase Auth; application emails (digest, reminders, mentions) are sent by Edge Functions using the same Gmail SMTP account.
- **Google login:** Google OAuth via the provided Google Client ID / Secret (configured in Supabase Auth → Google provider).
- **Other providers:** none. WhatsApp/SMS stays behind a disabled stub adapter until a provider key is supplied.

---

## Data model (core tables)

- `profiles` — user, role, department
- `departments` — name, code, daily capacity (units)
- `working_calendar` — per-date workday flag + holiday name
- `tasks` — title, style ref, quantity, done, status, priority, planned dates, department, creator
- `task_progress` — append-only unit reports (delta) → trigger rolls up into `tasks.done`
- `task_mentions`, `notifications`, `daily_popup_ack`, `escalation_rules`
- `task_forecast` (view) — velocity, ETA, risk per task

---

## Delivery phases

1. **Phase 1 (MVP):** scaffold, auth/invite, departments, task CRUD, progress, in-app notifications, daily popup, email digest.
2. **Phase 2:** hourly reminders until complete, working calendar, plan-aware escalation, @mentions.
3. **Phase 3:** predictions (risk, workload, ETA), Insights page, WhatsApp-ready stub, deployment.

---

## Environment & decisions log

| Decision | Choice |
| --- | --- |
| Frontend stack | Vite + React SPA (not Next.js) |
| Hosting / scale | Supabase cloud + static host (Vercel/Netlify), <50 users |
| Auth | Magic link / OTP + Google OAuth |
| Email | Supabase SMTP via Gmail app password |
| Priority scale | 1 = highest |
| Task granularity | one task = one department + one quantity |
| Timezone | Asia/Kolkata; digest at 08:30 workdays |
| Commits | only with explicit permission |
