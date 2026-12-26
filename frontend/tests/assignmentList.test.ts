import { expect, it, vi } from 'vitest'
import { listAssignments } from '../src/production/tasks'

const assignments = Array.from({length:1002}, (_,i) => ({ id:String(i), status:'draft', ppc_staff:{name:`Planner ${i}`} }))
vi.mock('../src/lib/supabase', () => ({supabase:{from:() => {
  const query = {
    select:() => query, order:() => query,
    data:assignments.slice(0,1000), error:null,
    range:(start:number,end:number) => ({ data:assignments.slice(start,end+1), error:null, count:assignments.length }),
  }
  return query
}}}))

it('includes draft owners beyond the default Supabase limit in report data', async () => {
  const rows = await listAssignments()
  expect(rows).toHaveLength(1002)
  expect(rows.at(-1)?.assignee_name).toBe('Planner 1001')
})
