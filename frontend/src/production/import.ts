import { parseWorkbook, type PlanLine } from '../lib/planImport'
import { readPlanFile } from '../lib/planFile'

type Row = Record<string, unknown>
const text = (v:unknown) => String(v ?? '').trim().replace(/\s+/g,' ')
export const norm = (v:unknown) => text(v).toUpperCase()
const key = (...fields:unknown[]) => JSON.stringify(fields.map(norm))

export function identityKey(c: Pick<Article, 'buyer' | 'po' | 'designNo' | 'design' | 'article' | 'size' | 'colour' | 'process'>): string {
  return [c.buyer, c.po, c.designNo, c.design, c.article, c.size, c.colour, c.process].map(norm).join('|')
}

function asDate(value:unknown) {
  if (value instanceof Date && Number.isFinite(+value)) {
    return [value.getFullYear(),String(value.getMonth()+1).padStart(2,'0'),String(value.getDate()).padStart(2,'0')].join('-')
  }
  if (typeof value === 'number' && value > 30000 && value < 70000)
    return new Date((Math.floor(value)-25569)*86400000).toISOString().slice(0,10)
  const date = text(value).replace(/^(\d{2})[/.-](\d{2})[/.-](\d{4})$/, '$3-$2-$1')
  return /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().startsWith(date) ? date : null
}

export function parseMeeting(rows:Row[], plans:PlanLine[], source:string) {
  const byOrder = new Map<string,PlanLine[]>()
  for (const p of plans) {
    const id = key(p.buyer,p.order)
    byOrder.set(id,[...byOrder.get(id) ?? [],p])
  }
  const matches = new Map<PlanLine,number>()
  const counts = new Map<string,number>()
  const skipped:string[] = []
  const lines = rows.flatMap((r,index) => {
    const row = Number(r.row ?? index+3)
    if (norm(r.B) !== 'RUNNING') {
      if (r.L || r.B) skipped.push(`Row ${row}: not running`)
      return []
    }
    const warnings:string[] = []
    const qty = (k:string) => {
      if (!text(r[k])) return null
      const s = text(r[k])
      if (/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(s)) return Number(s.replaceAll(',',''))
      warnings.push(`Invalid ${k}`)
      return null
    }
    const date = (k:string) => {
      const d = asDate(r[k])
      if (!d && text(r[k])) warnings.push(`Invalid ${k}`)
      return d
    }
    const buyer=text(r.K), po=text(r.L), designNo=text(r.M), design=text(r.N), product=text(r.O)
    const size=text(r.P), colour=text(r.Q), article=text(r.T), process=text(r.U)
    const identity=key(buyer,po,designNo,design,product,size,colour,article,process)
    counts.set(identity,(counts.get(identity) ?? 0)+1)
    const orderPlans=byOrder.get(key(buyer,po)) ?? []
    const candidates=orderPlans.filter(p => (!p.product || norm(p.product)===norm(product)) &&
      (!p.design || [norm(design),norm(designNo)].includes(norm(p.design))))
    for (const p of candidates) matches.set(p,(matches.get(p) ?? 0)+1)
    const ordered=qty('R'), pp=date('A'), ex=date('F')
    if (!buyer || !po || !designNo || !design) warnings.push('Incomplete identity')
    if (!ordered || !Number.isInteger(ordered)) warnings.push('Check PO quantity')
    if (!pp || !ex || pp>ex) warnings.push('Check dates')
    if (plans.length && !candidates.length) warnings.push('No matching plan')
    const extra=['AN','CV','DV','EH'].map(k => text(r[k])).filter(v => v && !['NA','N/A','NONE','-'].includes(norm(v)))
    const formula = String(r.formula ?? '').replaceAll('$','').toUpperCase()
    const fabricSource = ['AC','AG','W'].find(c => formula === c+row) ?? ''
    return [{ source,row,identity,buyer,po,designNo,design,product,article,size,colour,process,extra,ordered,pp,ex,
      warehouse:qty('BT'),issued:qty('BD'),issueDate:date('BC'),warehouseDue:date('BB'),
      fabric:{W:qty('W'),AC:qty('AC'),AG:qty('AG')},fabricSource,fabricStatus:text(r.BU),fabricDate:date('BV'),
      factory:text(r.FB), locations:{Cutting:text(r.BQ),Sewing:text(r.CN),Packing:text(r.DN)},
      due:{Cutting:date('BM'),Sewing:date('CG'),Checking:date('DL'),Packing:date('EJ') ?? date('DL'),Dispatch:ex},
      cut:qty('BR'),sewn:qty('CI'),checked:qty('DU'),packed:qty('EK'),ready:qty('EY'),readyDate:date('EZ'),
      shipped:qty('EV'),shippedDate:date('EX'),shipment:date('G'),trimsDue:date('CB'),
      accessories:[text(r.BZ),text(r.CA)],candidates,warnings }]
  })
  for (const l of lines) {
    if (counts.get(l.identity)!>1) l.warnings.push('Repeated article')
    if (l.candidates.some(p => matches.get(p)!>1)) l.warnings.push('Shared plan entry')
  }
  return {lines,skipped,unmatched:plans.filter(p => !matches.has(p))}
}
export type Article = ReturnType<typeof parseMeeting>['lines'][number]

export async function readProduction(meeting:File,plan?:File) {
  if ([meeting,plan].some(f => f && f.size>25*1024*1024)) throw Error('Maximum file size is 25 MB.')
  const XLSX=await import('xlsx')
  const sheet=XLSX.read(await meeting.arrayBuffer(),{sheets:['Sheet1'],cellDates:true,cellHTML:false}).Sheets.Sheet1
  for (const [k,v] of Object.entries({B:'CURRENT STATUS',K:'BUYER NO',L:'ORDER NO',M:'DESIGN NO',N:'DESIGN NAME',R:'PO QTY',BT:'WH QTY',BD:'WH ISSUED QTY',F:'EX FACTORY'})) {
    if (norm(sheet?.[k+'2']?.v)!==v) throw Error(`Expected ${v} at Sheet1!${k}2`)
  }
  const rows=new Map<number,Row>()
  for (const addr of Object.keys(sheet)) {
    const m=/^([A-Z]+)(\d+)$/.exec(addr)
    if (!m || +m[2]<3) continue
    const k=m[1], row=+m[2], cell=sheet[addr]
    const r=rows.get(row) ?? {row} as Row
    r[k]=['K','L','M','T'].includes(k) ? cell.w ?? cell.v : cell.v
    if (k==='BT') r.formula=cell.f
    rows.set(row,r)
  }
  const plans=plan ? parseWorkbook(await readPlanFile(plan),{today:new Date()}).lines : []
  return parseMeeting([...rows.values()],plans,meeting.name)
}

export function matchTrims(line:Article, plans:Record<string,unknown>[]) {
  const snake = (camel:string) => camel.replace(/([A-Z])/g,'_$1').toLowerCase()
  const artField = (p:Record<string,unknown>, k:string) => {
    const art = Array.isArray(p['articles']) ? p['articles'][0] : undefined
    return norm(art?.[k] ?? art?.[snake(k)])
  }
  const matches=plans.filter(p =>
    norm(p.buyer)===norm(line.buyer) &&
    norm(p.order)===norm(line.po) &&
    artField(p,'designNo')===norm(line.designNo) &&
    artField(p,'product')===norm(line.product) &&
    artField(p,'size')===norm(line.size) &&
    artField(p,'colour')===norm(line.colour))
  return matches.map(p => {
    const matrix=(p['matrix']??{}) as Record<string,unknown[]>
    const items=Object.keys(matrix).filter(k =>
      Array.isArray(matrix[k]) && matrix[k].some((i:any) => !!i['stage']))
    return { revision:p['revision'] ?? '', code:p['code'] ?? '', items, date:'' }
  })
}
