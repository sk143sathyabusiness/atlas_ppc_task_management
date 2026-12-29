import { test,expect } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import * as XLSX from 'xlsx'

// Match the storage key supabase-js derives from the URL the dev server was
// started with (process env wins; otherwise fall back to frontend/.env).
function supabaseProjectRef(): string {
  let url = process.env.VITE_SUPABASE_URL
  if (!url && existsSync('.env')) {
    const line = readFileSync('.env', 'utf8').split(/\r?\n/).find(l => l.startsWith('VITE_SUPABASE_URL='))
    url = line?.slice('VITE_SUPABASE_URL='.length).trim()
  }
  try { return new URL(url ?? 'http://localhost:54321').hostname.split('.')[0] } catch { return 'localhost' }
}

for(const width of [1280,390]) test(`production preview and release at ${width}`,async({page})=>{
  const errors:string[]=[]
  page.setDefaultTimeout(7500)
  page.on('pageerror',error=>errors.push(error.message))
  page.on('console',msg=>{if(msg.type()==='error') errors.push(msg.text())})
  await page.setViewportSize({width,height:850})
  const user={id:'ppc',role:'master_admin',status:'approved',email:'test@atlas.com',full_name:'Test planner'}
  const storageKey=`sb-${supabaseProjectRef()}-auth-token`
  await page.addInitScript(([key,user])=>localStorage.setItem(key,JSON.stringify({user,access_token:'synthetic',refresh_token:'synthetic',expires_at:Date.now()/1000+3600,token_type:'bearer'})),[storageKey,user] as const)
  const lines:unknown[]=[]
  const writes:Record<string,unknown>[]=[]
  await page.route('**/rest/v1/**',async route=>{
    const req=route.request(), table=new URL(req.url()).pathname.split('/').pop()!
    let json:unknown=[]
    if(table==='permissions') json=[{code:'tasks.create',default_roles:['ppc','admin','master_admin']}]
    if(table==='profiles') json=req.headers().accept.includes('object')?user:[user]
    if(table==='production_lines') json=lines
    if(table==='departments') json=['Cutting','Sewing','Packing','Ready','Dispatch'].map(name=>({name,id:name,code:name,is_assignable:true}))
    if(table==='production_apply') {
      const {cmd}=req.postDataJSON(); writes.push(cmd)
      if(cmd.op==='import') lines.push({id:'line',data:cmd.data,version:1,ordered:500,released:0,steps:[],alerts:[]})
      json='line'
    }
    await route.fulfill({json})
  })
  await page.routeWebSocket('**/realtime/**',()=>{})
  await page.goto('/production')
  await expect(page.getByRole('heading',{name:'Production register'})).toBeVisible({timeout:5000})
  await page.getByRole('button',{name:'Import workbooks'}).click()
  const sheet:XLSX.WorkSheet={'!ref':'A1:BT3'}
  for(const [k,v] of Object.entries({B:'CURRENT STATUS',K:'BUYER NO',L:'ORDER NO',M:'DESIGN NO',N:'DESIGN NAME',R:'PO QTY',BT:'WH QTY',BD:'WH ISSUED QTY',F:'EX FACTORY'})) sheet[k+2]={t:'s',v}
  for(const [k,v] of Object.entries({B:'RUNNING',K:'39',L:'0012',M:'D01',N:'Jasmine',O:'Cover',U:'YD',R:'500',BD:'200',A:'2026-02-01',F:'2026-12-26'})) sheet[k+3]={t:'s',v}
  const wb=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb,sheet,'Sheet1')
  await page.getByLabel('Meeting file').setInputFiles({name:'test.xlsx',mimeType:'application/octet-stream',buffer:XLSX.write(wb,{type:'buffer',bookType:'xlsx'})})
  await page.getByRole('button',{name:'Preview files'}).click()
  await expect(page.getByText(/Jasmine/).first()).toBeVisible()
  expect(writes).toHaveLength(0)
  await page.getByRole('button',{name:'Review line'}).first().click()
  await page.getByRole('button',{name:'Save line'}).click()
  await page.getByText('Release a trip',{exact:true}).click()
  await expect(page.getByLabel('Allocation (pcs)')).toHaveValue('200')
  await page.getByLabel('Trip reference').fill('T1')
  await page.getByLabel('I verified the route and issue').check()
  await page.getByRole('button',{name:'Release trip'}).click()
  await expect.poll(()=>writes.length).toBe(2)
  expect(writes[1]).toMatchObject({op:'release',qty:200,version:1,trip:'T1'})
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  expect(errors).toEqual([])
})
