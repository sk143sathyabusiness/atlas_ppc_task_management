import { useState } from 'react'
import { guessDepartment } from '../lib/planImport'
import { clock, localDay, proposal } from './model'
import { name, number, type Access, type Line, type Step } from './register'

type Props=Access & {line:Line}

function Owner({stage,line,departments,people}:{stage:string}&Pick<Props,'line'|'departments'|'people'>) {
  const [department,setDepartment]=useState(departments.find(d=>d.name.toLowerCase()===stage.toLowerCase())?.id??guessDepartment(stage,departments)??'')
  const members=people.filter(p=>p.department_id===department)
  const location=line.data.locations[stage as keyof typeof line.data.locations]??''
  return <div className="grid gap-2 border-t border-stone-200 py-2 sm:grid-cols-2 lg:grid-cols-4">
    <label>{stage}<select className="field" value={department} onChange={e=>setDepartment(e.target.value)} required name="department"><option value="">Department</option>{departments.map(d=><option value={d.id} key={d.id}>{d.name}</option>)}</select></label>
    <label>Location<input className="field" name="location" defaultValue={location}/></label>
    <label>Assignee<select key={department} className="field" name="owner"><option value="">Saved owner or HOD</option>{members.map(p=><option key={p.id} value={p.id}>{p.full_name||p.email}</option>)}</select></label>
    <label className="self-center"><input type="checkbox" name={`remember:${stage}`}/> Remember owner here</label>
  </div>
}

export function Release(props:Props) {
  const {line,save}=props, a=line.data
  const [mode,setMode]=useState(line.steps[0]?.allocation.issue.mode??(a.issued==null?'manual':'cumulative'))
  const [route,setRoute]=useState(['Cutting','Sewing',...a.extra.filter(v=>!['Cutting','Sewing','Packing','Ready','Dispatch'].includes(v)),'Packing'].join(', '))
  const stages=[...route.split(',').map(v=>v.trim()).filter(Boolean),'Ready','Dispatch']
  const delta=proposal(a.issued,line.released,line.ordered)
  const suggested=mode==='manual'?null:mode==='cumulative'?delta:a.issued
  const left=line.ordered-line.released
  if(!left) return null
  return <details className="card p-4 text-sm">
    <summary className="cursor-pointer font-semibold">Release a trip</summary>
    <p className="mt-3">{number(left)} pcs remaining · BD {number(a.issued)} · Recorded issue {number(line.released)} · Cumulative difference {number(delta)}</p>
    {mode==='cumulative' && !delta && <p className="text-amber-900">No verified increase. Check manual releases, missing data or corrections before releasing.</p>}
    <form className="mt-3 space-y-3" onSubmit={async e=>{
      e.preventDefault(); const v=new FormData(e.currentTarget)
      const row=(k:string,i:number)=>String(v.getAll(k)[i])
      const qty=Number(v.get('qty'))
      await save({op:'release',mode,qty,total:Number(v.get('total'))||qty,trip:v.get('trip'),sourceRef:v.get('sourceRef'),date:v.get('date'),priority:Number(v.get('priority')),note:v.get('note'),
        route:stages.map((stage,i)=>({stage,department:row('department',i),owner:row('owner',i),location:row('location',i),remember:v.has(`remember:${stage}`)}))})
    }}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label>Issue mode<select className="field" value={mode} onChange={e=>setMode(e.target.value)}><option value="cumulative">Cumulative BD</option><option value="latest">Latest issue</option><option value="row">Separate issue row</option><option value="manual">Manual confirmation</option></select></label>
        <label>Trip reference<input required className="field" name="trip" placeholder="Unique warehouse issue ID" /></label>
        {['latest','row','manual'].includes(mode)&&<label>Warehouse ticket<input required className="field" name="sourceRef" placeholder="Stable source issue ID"/></label>}
        <label>Issued on<input type="date" name="date" required className="field" defaultValue={a.issueDate??localDay()} max={localDay()}/></label>
        <label>Allocation (pcs)<input key={mode} type="number" required min={1} max={mode==='manual'?left:Math.min(left,suggested??0)} name="qty" defaultValue={suggested??''} className="field"/></label>
        <label>Whole trip (if shared)<input type="number" min={1} name="total" className="field" placeholder="Defaults to allocation"/></label>
        <label>Task priority<select className="field" name="priority" defaultValue="3">{[1,2,3,4,5].map(n=><option key={n} value={n}>P{n}</option>)}</select></label>
      </div>
      <label className="block">Process route · {a.process} · comma separated<input className="field" value={route} onChange={e=>setRoute(e.target.value)}/></label>
      <p className="text-xs text-stone-600">Start with Cutting, include Sewing and end with Packing. Verify any additional processes. Readiness and dispatch follow packing.</p>
      {stages.map((s,i)=><Owner key={`${s}-${i}`} {...props} stage={s}/>)}
      <label className="block">Confirmation source and notes<input name="note" className="field" required={mode==='manual'}/></label>
      <label className="block"><input required type="checkbox"/> I verified the route and issue against previous tasks and releases.</label>
      <button className="btn btn-primary" disabled={mode!=='manual'&&!suggested}>Release trip</button>
    </form>
  </details>
}

export function StepControl({step:s,line,me,planner,people,save}:Props&{step:Step}) {
  const task=s.task, previous=line.steps.find(p=>p.allocation_id===s.allocation_id&&p.seq===s.seq-1)
  const incoming=(previous?.sent??task.quantity)-s.received
  const [op,setOp]=useState('')
  const mine=s.owner_id===me.id||me.role==='hod'&&s.department===me.department_id
  const end=task.completed_at?localDay(new Date(task.completed_at)):null
  const timing=clock(line.data.pp,s.confirmed_due,end)
  const options=s.stage==='Dispatch' ? [['depart','Record departure',task.quantity-task.done]] as const : [['receive','Confirm receipt',incoming],['complete','Report completion',s.received-task.done],['send','Hand over',task.done-s.sent]] as const
  const limit=options.find(o=>o[0]===op)?.[2]
  return <div className="border-t border-stone-200 py-3 text-sm">
    <div className="grid gap-2 md:grid-cols-[1fr_1fr_1fr_auto] md:items-center">
      <div><b>{s.seq}. {s.stage}</b> · {name(people,s.owner_id)}<p className="text-xs text-stone-600">{s.location} · PP age {timing.age??'—'}d · P{task.priority}</p></div>
      <div>{s.stage==='Dispatch'?`${task.done} departed`:`${s.received} in · ${task.done} done · ${s.sent} out`}<p className="text-xs text-stone-600">{s.stage==='Dispatch'?(task.done>(previous?.task.done??0)?'Verify readiness · ':''):`${incoming} awaiting receipt · `}{task.quantity-task.done} left</p></div>
      <div>{s.confirmed_due??'Awaiting commitment'}<p className="text-xs text-stone-600">Initial {s.original_due??'—'} · {timing.label}</p></div>
      {(mine||planner)&&<select aria-label={`${s.stage} action`} className="field" value={op} onChange={e=>setOp(e.target.value)}>
        <option value="">Action</option>{mine&&options.map(([code,label,amount])=>amount>0&&<option key={code} value={code}>{label} ({amount})</option>)}
        {mine&&!end&&<option value="commit">Confirm / revise date</option>}
        <option value="request">Request input</option>{planner&&<option value="assign">Reassign</option>}
      </select>}
    </div>
    {op&&<form key={op} className="mt-2 grid items-end gap-2 sm:grid-cols-2 lg:grid-cols-4" onSubmit={async e=>{
      e.preventDefault();const v=new FormData(e.currentTarget)
      await save({op,task:s.task_id,qty:Number(v.get('qty'))||null,date:v.get('date'),owner:v.get('owner'),note:v.get('note'),blocked:v.has('blocked')})
    }}>
      {(limit!=null||op==='request')&&<label>Quantity<input type="number" name="qty" min={1} max={limit} required className="field"/></label>}
      {['commit','request'].includes(op)&&<label>Due date<input type="date" required name="date" defaultValue={s.confirmed_due??s.original_due??''} className="field"/></label>}
      {['request','assign'].includes(op)&&<label>Responsible person<select name="owner" required className="field"><option value="">Select person</option>{people.filter(p=>op==='request'||p.department_id===s.department).map(p=><option key={p.id} value={p.id}>{name(people,p.id)}</option>)}</select></label>}
      {op==='request'&&<label><input type="checkbox" name="blocked"/> Blocking scheduled work</label>}
      {op==='depart'&&<label>Departure date<input type="date" required name="date" max={localDay()} defaultValue={localDay()} className="field"/></label>}
      <label>{op==='depart'?'Gate reference':'Reason / reference'}<input name="note" required={['assign','request','depart'].includes(op)||op==='complete'&&s.stage==='Ready'} className="field"/></label>
      <button className="btn btn-primary">Save action</button>
    </form>}
  </div>
}
