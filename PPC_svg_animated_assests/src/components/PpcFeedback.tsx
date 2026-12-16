import { useState } from 'react';
import './ppc-feedback.css';

export type PpcState = 'assigned' | 'in-progress' | 'progress-saved' | 'completed' | 'at-risk' | 'overdue' | 'no-progress' | 'reminder' | 'all-clear' | 'empty' | 'error' | 'loading' | 'holiday' | 'escalated';
export const feedback: Record<PpcState, {title: string; message: string; tone: string}> = {
  assigned: {title:'Task assigned', message:'A new production task is ready.', tone:'blue'},
  'in-progress': {title:'Production in progress', message:'Continue reporting completed pieces.', tone:'blue'},
  'progress-saved': {title:'Progress saved', message:'Your report was accepted.', tone:'blue'},
  completed: {title:'Target achieved!', message:'The confirmed production quantity is complete.', tone:'green'},
  'at-risk': {title:'At risk', message:'Forecast indicates a possible delay. Review the plan.', tone:'amber'},
  overdue: {title:'Task overdue', message:'Review the remaining quantity and recovery plan.', tone:'red'},
  'no-progress': {title:'Progress stalled', message:'Check the configured no-progress threshold.', tone:'amber'},
  reminder: {title:'Workday reminder', message:'Outstanding assigned tasks need attention.', tone:'blue'},
  'all-clear': {title:'All caught up!', message:'No incomplete tasks in this view.', tone:'green'},
  empty: {title:'No tasks to show', message:'Change filters or create a task if permitted.', tone:'neutral'},
  error: {title:'Something went wrong', message:'The request failed. Try again.', tone:'red'},
  loading: {title:'Loading', message:'Retrieving production data.', tone:'blue'},
  holiday: {title:'Non-working day', message:'Workday-based reminders follow the calendar.', tone:'neutral'},
  escalated: {title:'Escalation triggered', message:'The configured escalation condition has been met.', tone:'red'},
};
export type ConfirmedTask = { quantity: number; done: number; overdue?: boolean; stalled?: boolean; atRisk?: boolean };
/** Pass authoritative server quantities and calendar/forecast flags, not client guesses. */
export function taskVisual(t: ConfirmedTask): PpcState {
  if (!Number.isFinite(t.quantity) || !Number.isFinite(t.done) || t.quantity <= 0 || t.done < 0) return 'error';
  if (t.done >= t.quantity) return 'completed';
  if (t.overdue) return 'overdue';
  if (t.stalled) return 'no-progress';
  if (t.atRisk) return 'at-risk';
  return t.done > 0 ? 'in-progress' : 'assigned';
}
export function PpcFeedback({state, task, message, onAction, actionLabel, compact = false, baseUrl = import.meta.env.BASE_URL}: {
  state: PpcState; task?: ConfirmedTask; message?: string; onAction?: () => void; actionLabel?: string; compact?: boolean; baseUrl?: string;
}) {
  const [replay, setReplay] = useState(0);
  const item = feedback[state];
  const valid = task && Number.isFinite(task.done) && Number.isFinite(task.quantity) && task.quantity > 0 && task.done >= 0;
  const percent = valid && task ? Math.min(100, Math.max(0, 100 * task.done / task.quantity)) : 0;
  const path = `${baseUrl.replace(/\/?$/, '/') }ppc-assets/${state}.svg`;
  return <section className={`ppc-feedback ppc-${item.tone} ${compact ? 'ppc-compact' : ''}`} aria-busy={state === 'loading'}>
    <img className="ppc-art" key={`${state}-${replay}`} src={replay ? `${path}?replay=${replay}` : path} alt="" width="320" height="240" />
    <div className="ppc-copy" role="status" aria-live="polite"><h3>{item.title}</h3><p>{message ?? item.message}</p>
      {valid && task && <div className="ppc-progress"><div className="ppc-progress-label"><span>{task.done.toLocaleString('en-IN')} / {task.quantity.toLocaleString('en-IN')} pcs</span><strong>{Math.floor(percent)}%</strong></div><progress value={percent} max={100} aria-label="Production quantity completed"/><small>{Math.max(0, task.quantity - task.done).toLocaleString('en-IN')} pcs remaining</small></div>}
    </div>
    <div className="ppc-actions">{onAction && actionLabel && <button type="button" onClick={onAction}>{actionLabel}</button>}<button type="button" className="ppc-replay" onClick={() => setReplay(x => x + 1)} aria-label="Replay animation">↻ Replay</button></div>
  </section>;
}
