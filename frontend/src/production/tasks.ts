import { supabase } from '../lib/supabase'
import { resolveAssignee, type Staff } from './resolve'

export type Assignment = {
  id: string
  article_id: string
  department: string
  factory: string
  location: string
  assignee_id: string | null
  assignee_name?: string | null
  resolution_path: 'employee' | 'hod_fallback' | 'unresolved'
  status: 'draft' | 'released'
  note?: string | null
  eta?: string | null
  updated_at?: string | null
}

export async function listStaff(): Promise<Staff[]> {
  const { data, error } = await supabase.from('ppc_staff').select('id,name,department,factory,location,is_hod,active').eq('active', true)
  if (error) throw error
  return (data ?? []) as Staff[]
}

export async function listAssignments(status?: 'draft' | 'released'): Promise<Assignment[]> {
  const pageSize = 1000
  const rows: any[] = []
  for (let from = 0;; from += pageSize) {
    let q = supabase.from('ppc_assignments').select('id,article_id,department,factory,location,assignee_id,resolution_path,status,note,eta,updated_at,ppc_staff(name)').order('updated_at', { ascending: false }).range(from, from + pageSize - 1)
    if (status) q = q.eq('status', status)
    const { data, error } = await q
    if (error) throw error
    const page = (data ?? []) as any[]
    rows.push(...page)
    if (page.length < pageSize) break
  }
  return rows.map((r: any) => ({ ...r, assignee_name: r.ppc_staff?.name ?? null }))
}

export async function saveAssignment(input: { article_id: string; department: string; factory: string; location: string; note?: string; eta?: string }): Promise<string> {
  const { data, error } = await supabase.rpc('ppc_upsert_assignment', { cmd: {
    article_id: input.article_id, department: input.department, factory: input.factory, location: input.location, note: input.note ?? null, eta: input.eta || null,
  } })
  if (error) throw error
  return String(data)
}

export async function releaseAssignment(id: string): Promise<void> {
  const { error } = await supabase.rpc('ppc_release_assignment', { p_id: id })
  if (error) throw error
}

export { resolveAssignee }

export async function createAssignment(input: { article_id: string; department: string; factory: string; location: string; note?: string; eta?: string }): Promise<string> {
  return saveAssignment(input)
}
export async function listTasks(opts?: { status?: 'draft' | 'released' }): Promise<Assignment[]> {
  return listAssignments(opts?.status)
}
export async function releaseTask(id: string): Promise<void> {
  return releaseAssignment(id)
}
