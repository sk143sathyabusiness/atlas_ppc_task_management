import { describe, expect, it } from 'vitest'
import { packingReadiness, packingSummary } from '../src/production/packing'
import type { EngineArticle } from '../src/production/engineClient'

function a(over: Partial<EngineArticle>): EngineArticle {
  return { id:'1', buyer:null,po:null,design_no:null,design:null,product:null,size:null,colour:null,article:null,process:null,pp:null,ex:null,ordered:100,wh_qty:null,issued:0,packed:0,packed_target:100,goods_ready:null,shipped:null,packing_readiness:'not_started',bom_match:'unique',bom_rows:1,master_match:'unique',warnings:[], stages:{cutting:{qty:0,target:100,status:'not_started'},sewing:{qty:0,target:100,status:'not_started'},checking:{qty:0,target:100,status:'not_started'}}, ...over }
}

describe('packingReadiness', () => {
  it('classifies states', () => {
    expect(packingReadiness(a({ packed:0, stages:{cutting:{qty:0,target:100,status:'not_started'},sewing:{qty:0,target:100,status:'not_started'},checking:{qty:0,target:100,status:'not_started'}} }))).toBe('not_started')
    expect(packingReadiness(a({ packed:0, stages:{cutting:{qty:100,target:100,status:'complete'},sewing:{qty:100,target:100,status:'complete'},checking:{qty:100,target:100,status:'complete'}} }))).toBe('ready_to_pack')
    expect(packingReadiness(a({ packed:30, packed_target:100 }))).toBe('in_progress')
    expect(packingReadiness(a({ packed:100, packed_target:100 }))).toBe('packed')
    expect(packingReadiness(a({ packed:30, packed_target:100, stages:{cutting:{qty:100,target:100,status:'complete'},sewing:{qty:100,target:100,status:'complete'},checking:{qty:100,target:100,status:'complete'}} }))).toBe('short')
  })
  it('summary counts sum', () => {
    const s = packingSummary([a({packed:0}), a({packed:100,packed_target:100}), a({packed:10,packed_target:100})])
    expect(Object.values(s).reduce((n,v)=>n+v,0)).toBe(3)
  })

  it('readiness is independent of warehouse discrepancy', () => {
    const base = a({ packed:50, packed_target:100, wh_qty:0, stages:{cutting:{qty:100,target:100,status:'complete'},sewing:{qty:100,target:100,status:'complete'},checking:{qty:100,target:100,status:'complete'}} } as any)
    expect(packingReadiness(base)).toBe('short')
    expect(packingReadiness({ ...base, wh_qty: 9999 } as any)).toBe('short')
  })
})
