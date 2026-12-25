import { expect, it } from 'vitest'
import { parseMeeting, readProduction, matchTrims } from '../src/production/import'
import * as XLSX from 'xlsx'
import { clock, coverage, proposal, trimCoverage, fabricPieces } from '../src/production/model'

it('joins BOM by article and never infers supply from a plan code',()=>{
  const article={design_no:'03',design:'Rose',product:'Cover',size:'S',colour:'Red',po_qty:500,bom_rows:[2]}
  const plan={buyer:'39',order:'0012',revision:'abc',code:'SWR',articles:[article],matrix:{Label:[{bom_row:2,stage:'sewing'}],Zip:[{bom_row:3}]}}
  const line=parseMeeting([{B:'RUNNING',K:'39',L:'0012',M:'03',N:'Rose',O:'Cover',P:'S',Q:'Red',R:500}],[],'test').lines[0]
  expect(matchTrims(line,[plan,{...plan,order:'12'}])).toEqual([{revision:'abc',code:'SWR',items:['Label'],date:''}])
  expect(matchTrims({...line,colour:'Green'},[plan])).toEqual([])
  expect(fabricPieces(500,'m',null)).toBeNull()
  expect(fabricPieces(500,'m',1.5)).toBe(333)
})

it('matches sparse Sheet1 entries without losing formatted numbers or assigning shared plan quantities',async()=>{
  const sheet=XLSX.utils.aoa_to_sheet([[]])
  const columns={B:'CURRENT STATUS',K:'BUYER NO',L:'ORDER NO',M:'DESIGN NO',N:'DESIGN NAME',R:'PO QTY',BT:'WH QTY',BD:'WH ISSUED QTY',F:'EX FACTORY'}
  for(const [c,v] of Object.entries(columns)) sheet[c+'2']={v,t:'s'}
  sheet['!ref']='A1:BT9022'
  for(const i of [9021,9022]) {
    for(const [c,v] of Object.entries({B:'RUNNING',K:'39',M:'D1',N:'Rose',O:'Cover',P:String(i)})) sheet[c+i]={v,t:'s'}
    sheet['L'+i]={v:12,t:'n',z:'0000'}
    sheet['R'+i]={v:500,t:'n'}
  }
  const book=XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(book,sheet,'Sheet1')
  const input={name:'test.xlsx',arrayBuffer:async()=>XLSX.write(book,{type:'array',bookType:'xlsx'})} as File
  const {lines}=await readProduction(input)
  expect(lines.map(l=>[l.row,l.po])).toEqual([[9021,'0012'],[9022,'0012']])
  const shared=parseMeeting(['S','L'].map(P=>({B:'RUNNING',K:'39',L:'0012',M:'D1',N:'Rose',O:'Cover',P})),
    [{buyer:'39',order:'0012',product:'Cover',design:'Rose'} as import('../src/lib/planImport').PlanLine],'test')
  expect(shared.lines.every(l=>l.warnings.includes('Shared plan entry'))).toBe(true)
})

it('preserves PO formatting, flags repeated articles and never treats blank BD as zero', () => {
  const row = { B:'RUNNING', K:'39', L:'0012', M:'03', N:'Rose', O:'Cover', R:500, BT:300, U:'YD' }
  const { lines } = parseMeeting([row, {...row,R:400}, {...row,M:'04',BR:new Date()}], [], 'sample')
  expect(lines[0].po).toBe('0012')
  expect(lines[0].issued).toBeNull()
  expect(lines[0].warnings).toContain('Repeated article')
  expect(lines[2].warnings).not.toContain('Repeated article')
  expect(lines[2].cut).toBeNull()
  expect(lines[2].warnings).toContain('Invalid BR')
})
it('reconciles manual releases with a later cumulative total', () => {
  expect(proposal(7000,3000,10000)).toBe(4000)
  expect(proposal(7000,7000,10000)).toBe(0)
  expect(proposal(2300,3000,10000)).toBeNull()
  expect(proposal(null,0,10000)).toBeNull()
  expect(proposal(10001,0,10000)).toBeNull()
})
it('freezes milestone age at completion, keeps due today distinct from overdue', () => {
  const day = '2026-12-26'
  expect(clock('2026-12-01',day,null,'2026-12-24')).toMatchObject({age:23,left:2,used:92})
  expect(clock(null,day,null,day)).toMatchObject({age:null,left:0,label:'Due today'})
  expect(clock('2026-12-01',day,'2026-12-27','2027-01-04')).toMatchObject({age:26,label:'1d late'})
  expect(clock(day,day,day,day).used).toBeNull()
  expect(coverage(null,100)).toBeNull()
  expect(coverage(1500,5000)).toBe(30)
})
it('uses the least covered mandatory trim and refuses to infer unknown supply', () => {
  const items = [{rate:2,received:4501},{rate:1,received:2200}]
  expect(trimCoverage(items,5000)).toBe(2200)
  expect(trimCoverage([...items,{rate:1,received:null}],5000)).toBeNull()
  expect(trimCoverage([],5000)).toBeNull()
})
