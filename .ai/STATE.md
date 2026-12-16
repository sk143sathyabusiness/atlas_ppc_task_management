# STATE

- **Date:** 2026-12-16
- **Status:** under active development. Vite + React + TS frontend, Supabase backend (project `cbilofenjsciqtxxmhhx`, linked). Git repo initialized (no commits yet — commits require explicit permission).
- **Done:** schema + RLS + triggers (progress rollup, assign/mention/progress notification triggers) pushed; 4 Edge Functions deployed (invite-user, morning-digest, reminder-cron, escalation-cron) and verified live; Auth configured with Gmail SMTP + Google OAuth (config push); function secrets set (SMTP_*); pg_cron schedules active (digest 03:00 UTC workdays, reminders hourly, escalation hourly at :15) with service key in Vault; auth shell, dashboard, task form/table, task detail, progress reporting, notifications bell + realtime toasts, daily popup, admin pages (users/departments/calendar/escalation), insights (risk/ETA/workload); PPC animated SVG asset pack integrated; Playwright e2e (login page + full PPC create→progress→notification flow) passing in Chromium; 27 unit tests passing.
- **Pending:** commits (need explicit permission); deploy frontend to a static host when ready.
- **This folder:** clean of unrelated artifacts. Prior Odoo work fully removed.
- **Outside this folder (untouched):** user-space PostgreSQL 17 cluster `%USERPROFILE%\pgdata-odoo` port 5433; REA configured globally for OpenCode.
