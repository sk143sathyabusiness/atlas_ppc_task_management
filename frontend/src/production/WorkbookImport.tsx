import { useState } from 'react'
import { norm, readProduction, type Article } from './import'
import { number, type Access, type Line } from './register'

export function WorkbookImport({lines,save,open}:{lines:Line[];save:Access['save'];open:(id:string)=>void}) {
  const [preview,setPreview]=useState<Awaited<ReturnType<typeof readProduction>>>()
  const [error,setError]=useState(''), [busy,setBusy]=useState(false), [q,setQ]=useState('')
  const [row,setRow]=useState<Article>()
  const [limit,setLimit]=useState(30)
  const results=preview?.lines.filter(l=>norm(`${l.po} ${l.designNo} ${l.design} ${l.product} ${l.article} ${l.process} ${l.warnings}`).includes(norm(q)))??[]
  const same=lines.find(l=>l.data.identity===row?.identity)
  const [mode,setMode]=useState('')
  const existing=lines.find(l=>l.id===mode)
  const review=!!row?.warnings.length || !!existing || !!row && lines.some(l=>l.data.buyer===row.buyer && l.data.po===row.po)
  return <section className="card min-w-0 space-y-4 p-4 text-sm">
    <form className="grid items-end gap-3 md:grid-cols-[1fr_1fr_auto]" onSubmit={async e=>{
      e.preventDefault();const values=new FormData(e.currentTarget),plan=values.get('plan') as File
      setBusy(true);setError('');setPreview(undefined);setRow(undefined)
      try {setPreview(await readProduction(values.get('meeting') as File,plan.size?plan:undefined))}
      catch(err){setError((err as Error).message)} finally {setBusy(false)}
    }}>
      <label className="min-w-0">Meeting file<input className="field" required type="file" name="meeting" accept=".xlsx" /></label>
      <label className="min-w-0">Factory plan (optional)<input className="field" type="file" name="plan" accept=".xlsb,.xlsx" /></label>
      <button className="btn btn-primary" disabled={busy}>{busy?'Reading…':'Preview files'}</button>
    </form>
    {error && <p role="alert" className="text-rose-800">{error}</p>}
    {preview && <>
      <details><summary className="cursor-pointer font-medium">{preview.lines.length} running rows · {preview.unmatched.length} unmatched plans · {preview.skipped.length} skipped</summary>
        <div className="max-h-36 overflow-auto">{preview.unmatched.map(p=><p key={p.key}>{p.buyer} / {p.order} · {p.design} · {p.sheet} {p.block}</p>)}{preview.skipped.map(s=><p key={s}>{s}</p>)}</div>
      </details>
      {row ? <form key={row.row} className="space-y-3" onSubmit={async e=>{
        e.preventDefault(); const v=new FormData(e.currentTarget), ref=String(v.get('ref')??'').trim()
        const identity=existing?.data.identity??(ref?JSON.stringify([row.identity,norm(ref)]):row.identity)
        const data={...row,identity,ordered:Number(v.get('ordered')),designNo:v.get('designNo'),design:v.get('design'),
          fabricSource:v.get('fabric'),candidates:row.candidates.filter((_,i)=>v.has(`plan${i}`))}
        const id=await save({op:'import',line:existing?.id,version:existing?.version,data,note:v.get('note')})
        if(id)open(id)
      }}>
        <h2 className="text-lg font-semibold">{row.buyer} / {row.po} · {row.product} · {row.article} · {row.size} {row.colour}</h2>
        <p>Sheet1:{row.row} · {row.process} {row.extra.join(' · ')} · WH {number(row.warehouse)} · Issued {number(row.issued)} · Ex-factory {row.ex??'unknown'}</p>
        <p className="text-amber-900">{row.warnings.join(' · ')}</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label>Design number<input className="field" required name="designNo" defaultValue={row.designNo} /></label>
          <label>Design name<input className="field" required name="design" defaultValue={row.design} /></label>
          <label>PO allocation (pcs)<input className="field" name="ordered" type="number" min={Math.max(1,existing?.released??0)} defaultValue={row.ordered??''} required /></label>
          <label>Fabric source<select className="field" name="fabric" defaultValue={row.fabricSource}><option value="">Unverified</option>{Object.entries(row.fabric).map(([k,v])=><option key={k} value={k}>{k} · {number(v)}</option>)}</select></label>
          <label>Match to register<select className="field" value={mode} onChange={e=>setMode(e.target.value)}>
            <option value="">New allocation</option>{lines.filter(l=>l.data.identity===row.identity||l.data.identity.startsWith('['+JSON.stringify(row.identity)+',')).map(l=><option key={l.id} value={l.id}>{l.data.designNo} · {l.data.article} · {l.data.size} · {l.ordered} · {l.id.slice(0,6)}</option>)}
          </select></label>
          {!existing && <label>Split reference<input className="field" name="ref" required={!!same||row.warnings.includes('Repeated article')} /></label>}
        </div>
        {existing && <p>Previous: {existing.ordered} ordered · {existing.released} released · BD {number(existing.data.issued)} · {existing.data.ex}. Existing tasks and commitments are retained.</p>}
        {row.candidates.map((p,i)=><label key={i} className="block"><input name={`plan${i}`} type="checkbox" defaultChecked={!row.warnings.includes('Shared plan entry')}/> {p.sheet} / {p.block} · {p.plannedStart} to {p.plannedEnd} · {p.quantity} pcs</label>)}
        {review && <label className="block">Review note: verify split, previous work and matching rows<input required name="note" className="field" /></label>}
        <button className="btn btn-primary">Save line</button> <button type="button" className="btn btn-ghost" onClick={()=>setRow(undefined)}>Back to preview</button>
      </form> : <>
        <input className="field" aria-label="Search preview" placeholder="Find PO, design, article or warning" value={q} onChange={e=>setQ(e.target.value)} />
        {results.slice(0,limit).map(l=><div key={l.row} className="flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 pt-3">
          <div><b>{l.po} · {l.designNo} {l.design}</b> · {l.product} · {l.size} {l.colour} · {number(l.ordered)} pcs
            <p className="text-xs text-stone-600">Row {l.row} · {l.process} · {l.warnings.join(' · ')||'Ready for review'}</p></div>
          <button className="btn btn-ghost" onClick={()=>{setMode(lines.find(x=>x.data.identity===l.identity)?.id??'');setRow(l)}}>Review line</button>
        </div>)}
        {results.length>limit && <button className="btn btn-ghost" onClick={()=>setLimit(limit+30)}>Show more</button>}
      </>}
    </>}
  </section>
}
