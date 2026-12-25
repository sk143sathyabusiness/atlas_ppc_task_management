export type Day = string | null
export type Qty = number | null
export const localDay = (date = new Date()) => new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric',
}).format(date)

export function proposal(issued: Qty, released: number, ordered: number) {
  return issued == null || issued < released || issued > ordered ? null : issued - released
}

export function coverage(quantity: Qty, ordered: Qty) {
  return quantity == null || !ordered || ordered < 0 ? null : Math.round(1000 * quantity / ordered) / 10
}

export function trimCoverage(items: {rate:number; received:Qty}[], target:number) {
  if (!items.length || items.some(i => i.received == null || i.rate <= 0)) return null
  return Math.min(target, ...items.map(i => Math.floor((i.received! + 1e-9) / i.rate)))
}

export function fabricPieces(ordered:Qty, unit:string|null, rate:number|null): number|null {
  if (ordered==null || rate==null) return null
  if (!unit || unit==='m') return Math.floor(ordered/rate)
  return ordered
}

export function clock(pp: Day, due: Day, completed: Day, today = localDay()) {
  const end = completed ?? today
  const days = (a:string,b:string) => (Date.parse(a)-Date.parse(b))/86400000
  const age = pp && pp <= end ? days(end,pp) : null
  const left = due ? days(due,end) : null
  const used = due && pp && due > pp && age != null ? Math.round(age*100/days(due,pp)) : null
  const label = left == null ? 'Date missing' : left < 0 ? `${-left}d ${completed ? 'late' : 'overdue'}`
    : completed ? 'On time' : left === 0 ? 'Due today' : `${left}d left`
  return { age, left, used, label }
}
