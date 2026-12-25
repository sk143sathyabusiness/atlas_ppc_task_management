# Production trips implementation plan

Approved design: `../specs/2026-12-24-production-trips-design.md`.

1. Test the dual-workbook reader with sparse rows, repeated designs, ambiguous joins and leading zeroes. Isolate pure import, coverage, timing and trip logic in `frontend/src/production`.
2. Migrate Supabase with order lines, warehouse issues and allocations, per-step task links, append-only evidence, owner assignments and alerts. Serialize changes per line, reject stale versions and exercise actual migration SQL against disposable Postgres. Test rights, duplicate requests, partial receipts and out-of-sequence updates.
3. Add `/production` inside the authenticated shell. Provide preview and review before writes, a PO-first production register, trip release and step controls, material evidence and independent milestone reporting. Link ordinary task details back to production controls.
4. Verify unit tests, build, database scenarios and a Chromium flow at phone and desktop sizes. Use synthetic fixtures and keep production workbooks local. Record outstanding operational requirements in handover notes.
5. Prepare production-branch CI for Cloudflare Workers. Before activating, provision a scoped deploy token and public frontend configuration, apply the migrations to the intended Supabase project and check permissions. Publishing requires explicit authorization.
