import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useProfile } from '../hooks/useProfile'
import { useProfiles } from '../hooks/useProfiles'
import { useDepartments } from '../hooks/useDepartments'
import { useMyPermissions } from '../hooks/usePermissions'
import { supabase } from '../lib/supabase'
import { clock, coverage, localDay, trimCoverage } from './model'
import { register, journal, name, number, total, severity, type Line, type Access, type Journal } from './register'
import { WorkbookImport } from './WorkbookImport'
import { Release, StepControl } from './Trip'

const pct=(q:number|null,target:number)=>q==null?'Unverified':`${coverage(q,target)}%`
const tones=['','bg-rose-100 text-rose-900','bg-amber-100 text-amber-900','bg-stone-100 text-stone-800','bg-emerald-50 text-emerald-800']
function Priority({level}:{level:number}) {
  return <span className={`inline-block whitespace-nowrap rounded-md px-2 py-1 text-xs font-semibold ${tones[level]}`}>{['','P1 Critical','P2 High','P3 Follow-up','Clear'][level]}</span>
}

function Register({lines,open,people}:{lines:Line[];open:(id:string)=>void;people:Access['people']}) {
  const [q,setQ]=useState(''),[level,setLevel]=useState(0),[limit,setLimit]=useState(40)
  const filtered=lines.filter(l=>{
    const a=l.data
    const fields=[a.buyer,a.po,a.designNo,a.design,a.product,a.size,a.colour,a.article,a.process,a.factory,a.ex,...l.steps.flatMap(s=>[s.stage,s.allocation.trip,s.location,name(people,s.owner_id)])].join(' ').toLowerCase()
    return (!level||severity(l)===level)&&q.trim().toLowerCase().split(/\s+/).every(t=>fields.includes(t))
  })
  const count=(key:'ordered'|'released')=>filtered.reduce((n,l)=>n+l[key],0)
  return <section className="card min-w-0 overflow-hidden text-sm">
    <div className="grid gap-3 p-4 sm:grid-cols-[1fr_12rem]">
      <input className="field" aria-label="Search production" placeholder="PO, design, process, location or person" value={q} onChange={e=>setQ(e.target.value)}/>
      <select className="field" aria-label="Alert priority" value={level} onChange={e=>setLevel(Number(e.target.value))}>{['All priorities','P1 Critical','P2 High','P3 Follow-up','Clear'].map((s,i)=><option key={i} value={i}>{s}</option>)}</select>
    </div>
    <p className="px-4 pb-4 text-stone-600">{filtered.length} lines · <b>{number(count('ordered'))}</b> ordered · <b>{number(count('released'))}</b> released · {filtered.filter(l=>severity(l)===1).length} critical</p>
    {!filtered.length?<p className="border-t border-stone-200 p-8 text-center">{lines.length?'No matching lines. Change the search or priority.':'No production lines yet. PPC can import the Meeting File above.'}</p>:
    <div className="overflow-x-auto"><table className="w-full whitespace-nowrap text-right text-sm">
      <thead className="bg-stone-100 text-xs text-stone-600"><tr>{['PO / design','Alert','Ex-factory','PO pcs','WH plan','Issued','Cut','Stitched','Packed','Ready','Out'].map(h=><th className="px-3 py-3 first:text-left" key={h}>{h}</th>)}</tr></thead>
      <tbody className="divide-y divide-stone-100">{filtered.slice(0,limit).map(l=>{
        const a=l.data
        return <tr key={l.id} className="hover:bg-brand-50"><td className="p-3 text-left"><button className="text-left hover:underline" onClick={()=>open(l.id)}><b>{a.po} · {a.designNo} {a.design}</b><span className="block text-xs text-stone-600">{a.buyer} / {a.article||a.product} · {a.size} {a.colour}</span></button></td>
          <td className="px-3"><Priority level={severity(l)}/></td><td className="px-3">{a.ex??'Missing'}</td>
          {[l.ordered,a.warehouse,l.released,...['Cutting','Sewing','Packing','Ready','Dispatch'].map(s=>total(l,s))].map((v,i)=><td className="px-3 font-mono" key={i}>{number(v)}</td>)}
        </tr>
      })}</tbody>
    </table></div>}
    {filtered.length>limit&&<button className="btn btn-ghost m-3" onClick={()=>setLimit(limit+40)}>More orders</button>}
  </section>
}

function Trims({events,line,save,planner}:{events:Journal[];line:Line}&Pick<Access,'save'|'planner'>) {
  const items=events.filter(e=>e.op==='trim').map(e=>e.payload).filter((p,i,list)=>list.findIndex(v=>v.note===p.note&&v.stage===p.stage)===i)
  return <details className="card p-4 text-sm"><summary className="cursor-pointer font-semibold">Trims and Stores · {items.length?`${items.length} items`:'Quantity unverified'}</summary>
    <p className="py-3">Commitment {line.data.trimsDue??'not confirmed'} · Record cumulative receipts, including units already used.</p>
    {['Cutting','Sewing','Packing'].map(stage=>{
      const group=items.filter(p=>p.stage===stage)
      const covered=trimCoverage(group.map(p=>({rate:p.rate!,received:p.received??null})),line.ordered)
      return <div key={stage} className="border-t border-stone-200 py-2"><b>{stage}</b> · {covered==null?'Quantity unverified':`${number(covered)} pcs supported by recorded items`}
        {group.map(p=><p key={p.note}>{p.note} · {number(p.received)} / {number(p.rate!*line.ordered)} {p.unit} · {p.received==null?'Confirm receipt':`${number(Math.max(0,p.rate!*line.released-p.received))} short for released work`} · {p.reference}</p>)}
      </div>
    })}
    {planner&&<form className="grid items-end gap-2 sm:grid-cols-3" onSubmit={async e=>{
      e.preventDefault();const v=new FormData(e.currentTarget)
      await save({op:'trim',stage:v.get('stage'),note:v.get('item'),unit:v.get('unit'),rate:Number(v.get('rate')),received:v.get('received')?Number(v.get('received')):null,reference:v.get('ref')})
    }}>
      <label>Process<select className="field" name="stage"><option>Cutting</option><option>Sewing</option><option>Packing</option></select></label>
      <label>Required item<input required name="item" className="field"/></label><label>Unit<input required name="unit" className="field"/></label>
      <label>Units per piece<input required type="number" min="0.000001" step="any" name="rate" className="field"/></label>
      <label>Received to date<input type="number" step="any" min="0" name="received" className="field"/></label>
      <label>Stores reference<input required name="ref" className="field"/></label><button className="btn btn-primary">Save evidence</button>
    </form>}
  </details>
}

function Detail(props:Access&{line:Line}) {
  const {line:l,people,me,planner,save}=props, a=l.data
  const history=useQuery({queryKey:['production-history',l.id,l.version],queryFn:()=>journal(l.id)})
  const steps=[...l.steps].sort((s,t)=>s.seq-t.seq)
  const finalDate=(stage:string)=>{
    const dates=steps.filter(s=>s.stage===stage&&s.task.completed_at).map(s=>s.task.completed_at!).sort()
    return total(l,stage)===l.ordered&&dates.length?localDay(new Date(dates[dates.length-1])):null
  }
  const timing=clock(a.pp,a.ex,finalDate('Dispatch'))
  const fabric=a.fabric[a.fabricSource as keyof typeof a.fabric]??null
  const quantities:[string,number|null][]=[['Fabric receipt',fabric],['WH plan',a.warehouse],['WH released',l.released],...Array.from(new Set(['Cutting','Sewing',...steps.map(s=>s.stage),'Packing','Ready','Dispatch']),s=>[s,total(l,s)] as [string,number|null])]
  return <div className="min-w-0 space-y-4 text-sm">
    <section className="card overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 p-4">
        <div><p className="text-xs font-medium text-stone-600">Buyer {a.buyer} / PO {a.po} · {a.factory} · {a.process}</p><h2 className="text-xl font-semibold">{a.designNo} {a.design}</h2><p>{a.product} · {a.article} · {a.size} {a.colour} · {number(l.ordered)} pcs</p></div>
        <div><Priority level={severity(l)}/><p className="mt-1 font-medium">Ex-factory {a.ex??'missing'} · {timing.label}</p><p className="text-xs">PP {a.pp??'missing'} · {timing.age??'—'}d old · {timing.used??'—'}% time used</p></div>
      </div>
      <div className="overflow-x-auto"><table className="w-full whitespace-nowrap text-right"><thead className="bg-stone-100 text-xs text-stone-600"><tr>{['Milestone','Quantity','PO balance','PO coverage','Actual','vs ex-factory'].map(t=><th className="p-3 first:text-left" key={t}>{t}</th>)}</tr></thead>
        <tbody>{quantities.map(([label,value])=>{
          const actual=finalDate(label)
          return <tr key={label} className="border-t border-stone-100"><th className="px-3 py-2 text-left font-medium">{label}</th><td className="px-3">{number(value)}</td><td className="px-3">{number(value==null?null:l.ordered-value)}</td><td className="px-3">{pct(value,l.ordered)}</td><td className="px-3">{actual??'—'}</td><td className="px-3">{actual?clock(a.pp,a.ex,actual).label:'—'}</td></tr>
        })}</tbody></table></div>
      <details className="p-4"><summary className="cursor-pointer font-medium">Source quantities and plan · {a.source} · row {a.row}</summary>
        <p>Fabric {a.fabricStatus} · W {number(a.fabric.W)} · AC {number(a.fabric.AC)} · AG {number(a.fabric.AG)} · BD {number(a.issued)}</p>
        <p>Reported only: cut {number(a.cut)} · stitched {number(a.sewn)} · checked {number(a.checked)} · packed {number(a.packed)} · ready {number(a.ready)} ({a.readyDate??'—'}) · shipped {number(a.shipped)} ({a.shippedDate??'—'})</p>
        {a.candidates.map(p=><p key={p.key}>{p.sheet} / {p.block} · {p.plannedStart} to {p.plannedEnd} · {p.quantity} pcs</p>)}
      </details>
    </section>
    {l.alerts.length>0&&<section className="card divide-y divide-stone-100 px-4">{l.alerts.map(alert=><div key={alert.id} className="flex flex-wrap items-center gap-3 py-3">
      <Priority level={alert.priority}/><div className="grow"><b>{alert.reason}</b><p>{name(people,alert.owner_id)} · since {localDay(new Date(alert.created_at))} · {clock(null,alert.due,null).label}</p></div>
      {alert.acknowledged_at?'Acknowledged':alert.owner_id===me.id&&<button className="btn btn-ghost" onClick={()=>save({op:'ack',reference:alert.id})}>Acknowledge</button>}
      {(planner||alert.owner_id===me.id)&&history.data?.some(e=>e.op==='request'&&e.request===alert.issue)&&<form className="flex gap-2" onSubmit={e=>{e.preventDefault();void save({op:'resolve',reference:alert.issue,note:new FormData(e.currentTarget).get('note')})}}><input className="field" required name="note" aria-label="Resolution" placeholder="Resolution"/><button className="btn btn-primary">Resolve</button></form>}
    </div>)}</section>}
    {planner&&<Release {...props}/>}
    {Array.from(new Set(steps.map(s=>s.allocation_id))).map(id=>{
      const group=steps.filter(s=>s.allocation_id===id), first=group[0]
      return <section className="card px-4" key={id}><h3 className="py-3 font-semibold">Trip {first.allocation.trip} · {number(first.task.quantity)} pcs · {first.allocation.issue.issue_date}</h3>{group.map(s=><StepControl key={s.task_id} {...props} step={s}/>)}</section>
    })}
    {history.isError?<p role="alert">Could not load the journal.</p>:history.data&&<>
      <Trims events={history.data} line={l} save={save} planner={planner}/>
      <details className="card p-4"><summary className="cursor-pointer font-semibold">Activity and commitments</summary>{history.data.map(e=><p key={e.request} className="mt-2 border-t border-stone-100 pt-2">{new Date(e.created_at).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})} · {name(people,e.actor)} · {steps.find(s=>s.task_id===e.task_id)?.stage} {e.op} {e.payload.trip} {e.payload.qty} {e.payload.date} {e.payload.note}</p>)}</details>
    </>}
  </div>
}

export function ProductionPage() {
  const [params,setParams]=useSearchParams(),id=params.get('line')
  const {data:me}=useProfile(), {data:people}=useProfiles(), {data:departments}=useDepartments(), {has}=useMyPermissions()
  const qc=useQueryClient()
  const {data:lines,isError,error}=useQuery({queryKey:['production',me?.id],queryFn:register,refetchInterval:60000})
  const line=lines?.find(l=>l.id===id)
  const [message,setMessage]=useState(''), [busy,setBusy]=useState(false)
  const planner=!!me&&['ppc','admin','master_admin'].includes(me.role)&&has('tasks.create')
  function open(line:string) {setMessage('');setParams(line?{line}:{})}
  const save:Access['save']=async cmd=>{
    if(busy)return null
    setBusy(true);setMessage('')
    try {
      const {error,data}=await supabase.rpc('production_apply',{cmd:{request:crypto.randomUUID(),line:id,version:line?.version,...cmd}})
      if(error) {setMessage(error.message);return null}
      await Promise.all(['production','tasks','task','task-progress'].map(key=>qc.invalidateQueries({queryKey:[key]})))
      return data as string
    }catch{setMessage('Connection interrupted. Refresh and verify before retrying.');return null}
    finally{setBusy(false)}
  }
  return <div className="min-w-0 space-y-4 tabular-nums">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><h1 className="text-2xl font-semibold tracking-tight">Production register</h1><p className="text-sm text-stone-600">{localDay()} · India time</p></div>
      {id||params.has('import')?<button className="btn btn-ghost" onClick={()=>open('')}>All orders</button>:planner&&<button className="btn btn-primary" onClick={()=>setParams({import:'1'})}>Import workbooks</button>}
    </div>
    {message&&<p role="alert" className="sticky top-2 z-10 rounded-lg bg-rose-100 p-3 text-rose-900">{message}</p>}
    <fieldset disabled={busy} className="min-w-0 disabled:opacity-70">
      {isError?<p role="alert">Register unavailable: {error.message}</p>:!lines||!me?<div className="skeleton h-48"/>:
        params.has('import')&&planner?<WorkbookImport lines={lines} save={save} open={open}/>:
        line?<Detail key={`${id}:${line.version}`} line={line} me={me} planner={planner} save={save} people={people?.filter(p=>p.status==='approved')??[]} departments={departments?.filter(d=>d.is_assignable)??[]}/>:
        <Register lines={lines} open={open} people={people??[]}/>}
    </fieldset>
  </div>
}
