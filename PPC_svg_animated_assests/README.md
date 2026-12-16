# Atlas / PPC — UI motion asset pack

Original animated SVG clipboard mascot, designed for the production task management workflow described in OVERVIEW.md (Vite, React, TypeScript, Tailwind and Supabase). The pack is frontend-only; it changes no database, authentication, notifications or scheduling behavior.

## Preview

Extract the ZIP, then open `preview.html` in a browser. No server or internet needed. The preview uses simulated data, not your live system. Select any state, replay an animation, toggle dark mode, or report +100 pcs on the sample 500-piece task. A partial submission uses progress-saved; reaching the target uses completed.

## Install

Copy the contents of `public/` and `src/components/` into the matching folders of your Vite project. Keep `ppc-assets` in `public`. There is no package installation. The React sample uses the existing React/Vite environment and Vite BASE_URL for subpath deployment.

```tsx
import { PpcFeedback, taskVisual } from './components/PpcFeedback';

// Map these flags from your actual server-side query/forecast/calendar results.
const confirmed = { quantity: task.quantity, done: task.done,
  overdue: serverFlags.overdue, stalled: serverFlags.stalled,
  atRisk: serverFlags.atRisk };
<PpcFeedback state={taskVisual(confirmed)} task={confirmed} />
```

After a successful progress mutation, refetch the trigger-maintained task row and use the confirmed quantities:

```tsx
const state = refreshedTask.done >= refreshedTask.quantity
  ? 'completed' : 'progress-saved';
<PpcFeedback state={state} task={refreshedTask} />
```

Use `error` on failed mutations; do not advance displayed progress until confirmed. For notifications, use compact mode or a small `<img src={...}>` beside text. The mascot is decorative; the text and progress numbers communicate actual state. Do not trigger celebration every time a completed card re-renders; use it on transition to completed or in a detail view. No-progress is not the same as overdue, and at-risk is a prediction, not a failure. Do not infer a task's deadline or reminder schedule from the browser clock; respect your existing workday calendar and server rules. Use `all-clear` only after successful retrieval of a genuinely empty incomplete-task set; use `empty` for filtered lists. `escalated` represents a confirmed escalation condition, not proof an email was delivered. 

## Asset map

| File | Suggested placement | Trigger |
|---|---|---|
| assigned.svg | PPC creation confirmation | Successful assignment |
| in-progress.svg | Task detail | Confirmed 0 < done < quantity |
| progress-saved.svg | Progress toast | Successful partial report |
| completed.svg | Task completion dialog | Confirmed done >= quantity |
| at-risk.svg | Insights | Forecast flag |
| overdue.svg | Task detail | Server overdue flag |
| no-progress.svg | Task detail | Configured workday no-progress threshold |
| reminder.svg | Daily popup / reminder | Incomplete assigned work |
| all-clear.svg | Daily popup / dashboard | No incomplete tasks in the relevant view |
| empty.svg | Filtered list | Successful query with no rows |
| error.svg | Error panel | Request failed |
| loading.svg | Loading panel | Request pending |
| holiday.svg | Calendar | Non-working day |
| escalated.svg | Escalation panel | Confirmed escalation condition |

All SVGs have transparent backgrounds, a 320×240 viewBox, descriptive metadata, embedded CSS animation and a reduced-motion media query. Most animations stop after 1–3 repeats; loading loops while displayed. Use as external image files, not inline repeated SVG markup (avoids duplicate title/desc IDs). SVG animation support can vary in email clients: use static text fallback for email. The included UI is a reference implementation, not a live backend integration. Your existing roles, RLS, progress triggers and notification behavior remain unchanged. No external runtime animation library, network request or secret is included.
