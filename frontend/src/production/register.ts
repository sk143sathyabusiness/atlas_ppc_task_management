import { supabase } from '../lib/supabase'
import type { Profile, Department, Task } from '../lib/types'
import type { Article } from './import'
import type { Day } from './model'

export interface Step {
  task_id:string; allocation_id:string; seq:number; stage:string; owner_id:string; department:string; location:string
  original_due:Day; confirmed_due:Day; received:number; sent:number; task:Task
  allocation:{trip:string;issue:{mode:string;issue_date:string;total:number}}
}
export interface Alert {
  id:string; owner_id:string; issue:string; priority:number; reason:string; due:Day; created_at:string; acknowledged_at:Day
}
export interface Line {
  id:string; version:number; ordered:number; released:number; data:Article; steps:Step[]; alerts:Alert[]
}
export interface Journal {
  request:string; op:string; actor:string; task_id:string|null; created_at:string
  payload:{note?:string; qty?:number; date?:string; reference?:string; stage?:string; rate?:number; received?:number|null; unit?:string; trip?:string; reserved?:number; issued?:number}
}
export interface Access {
  me:Profile; people:Profile[]; departments:Department[]; planner:boolean
  save:(cmd:Record<string,unknown>)=>Promise<string|null>
}
export const number = (q:number|null|undefined) => q==null?'—':q.toLocaleString('en-IN')
export const name = (people:Profile[], id:string) => {
  const p=people.find(x=>x.id===id)
  return p?.full_name || p?.email || 'Unassigned'
}
export const severity = (line:Line) => Math.min(4,...line.alerts.map(a=>a.priority))
export const total = (line:Line,stage:string) => {
  const steps=line.steps.filter(s=>s.stage===stage)
  return steps.length ? steps.reduce((n,s)=>n+s.task.done,0) : null
}
export async function register() {
  const records:Line[]=[]
  for(;;) {
    const {data,error}=await supabase.from('production_lines').select(`id,version,data,ordered,released,
      alerts:production_alerts(*),steps:production_steps(*,task:tasks(*),allocation:production_allocations(trip,issue:production_issues(mode,issue_date,total)))`)
      .is('alerts.resolved_at',null).order('id').range(records.length,records.length+249)
    if(error) throw error
    records.push(...data as unknown as Line[])
    if(data.length<250) return records.sort((a,b)=>severity(a)-severity(b)||(a.data.ex??'9999').localeCompare(b.data.ex??'9999'))
  }
}
export async function journal(line:string) {
  const {data,error}=await supabase.from('production_events').select('request,op,actor,task_id,created_at,payload').eq('line_id',line).order('created_at',{ascending:false})
  if(error) throw error
  return data as Journal[]
}
