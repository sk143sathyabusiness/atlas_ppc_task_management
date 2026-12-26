import { describe, expect, it } from 'vitest'
import { resolveAssignee } from '../src/production/resolve'

const staff = [
  { id:'h1', name:'HOD', department:'cutting', factory:'F1', location:'L1', is_hod:true, active:true },
  { id:'e1', name:'Zed', department:'cutting', factory:'F1', location:'L1', is_hod:false, active:true },
  { id:'e2', name:'Ann', department:'cutting', factory:'F1', location:'L1', is_hod:false, active:true },
]

describe('resolveAssignee', () => {
  it('picks deterministic employee at exact location', () => {
    const r = resolveAssignee(staff as any, 'cutting', 'F1', 'L1')
    expect(r.path).toBe('employee')
    expect(r.assignee?.id).toBe('e2')
  })
  it('falls back to HOD', () => {
    const r = resolveAssignee(staff as any, 'cutting', 'F1', 'L2')
    expect(r.path).toBe('hod_fallback')
    expect(r.assignee?.id).toBe('h1')
  })
  it('returns unresolved when no hod', () => {
    const r = resolveAssignee([{...staff[0], is_hod:false, id:'x'}] as any, 'sewing', 'F1', 'L2')
    expect(r.path).toBe('unresolved')
    expect(r.assignee).toBeNull()
  })
})
