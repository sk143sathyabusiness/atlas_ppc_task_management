import type { EngineArticle } from './engineClient'

export type CoverageStatus = 'missing' | 'partial' | 'covered' | 'over'

export function coverageSummary(articles: EngineArticle[]) {
  const out = { missing: 0, partial: 0, covered: 0, over: 0, unknown: 0 }
  for (const a of articles) {
    const s = a.coverage?.status
    if (s === 'missing' || s === 'partial' || s === 'covered' || s === 'over') out[s] += 1
    else out.unknown += 1
  }
  return out
}
