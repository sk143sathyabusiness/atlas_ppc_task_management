export type SourceRole = 'meeting' | 'bom' | 'master' | 'plan' | 'history'

export type SourceStatus = {
  role: SourceRole
  source_kind: 'upload' | 'drive' | 'onedrive' | null
  location: string | null
  original_name: string | null
  last_synced: string | null
  last_error: string | null
  has_document: boolean
}

export type TrimsStatus = {
  version: string[] | null
  as_of: string | null
  data_available: boolean
  error: string | null
}

export type TrackerState = 'ok' | 'info' | 'watch' | 'breach' | 'unknown'

export type TrackerCheck = { state: TrackerState; label: string }

export type TrackerAlert = {
  key: string
  label: string
  severity: TrackerState
  detail: string
}

export type TrimState = {
  state: 'none' | 'covered' | 'partial' | 'missing'
  missing: number
  partial: number
  covered: number
  groups: Array<{ trim_group: string; status: string; required: number; received: number }>
}

export type StageCheck = TrackerCheck & {
  qty: number | null
  ordered: number | null
  pct: number | null
  expected_pct: number | null
  trims: TrimState
}

export type PackingSide = {
  state: TrackerState
  label: string
  pct: number | null
  target: number | null
  shortfall: number | null
}

export type Tracker = {
  state: TrackerState
  checks: {
    wh: TrackerCheck & { wh_qty: number | null; ordered: number | null; shortfall: number | null }
    fabric: TrackerCheck & { status: string | null; date: string | null }
    cutting: StageCheck
    stitching: StageCheck
    packing: TrackerCheck & { packed: number | null; goods_ready: number | null; vs_po: PackingSide; vs_target: PackingSide }
    ex: TrackerCheck & { days_to_ex: number | null; ex_days: number | null; ex_overdue: boolean; shipped: boolean }
  }
  alerts: TrackerAlert[]
  ageing: { pp_days: number | null; pp_bucket: string | null }
}

export type EngineArticle = {
  id: string
  buyer: string | null
  po: string | null
  design_no: string | null
  design: string | null
  product: string | null
  size: string | null
  colour: string | null
  article: string | null
  process: string | null
  pp: string | null
  pp_week?: string | null
  pp_month?: string | null
  ex: string | null
  ex_week?: string | null
  ex_month?: string | null
  ex_factory?: string | null
  plan_match?: 'matched' | 'ambiguous' | 'missing' | null
  plan_start?: string | null
  plan_end?: string | null
  ordered: number | null
  wh_qty: number | null
  wh_plan?: number | null
  wh_commit?: string | null
  wh_issue_date?: string | null
  issued: number | null
  packed?: number | null
  packed_target?: number | null
  goods_ready?: number | null
  shipped?: number | null
  packing_readiness?: 'not_started' | 'in_progress' | 'ready_to_pack' | 'packed' | 'short'
  ageing?: { days: number | null; bucket: '0-7' | '8-14' | '15-30' | '31+' | 'missing_pp'; ex_days: number | null; ex_overdue: boolean; shipped: boolean }
  fabric_status?: string | null
  wh_fabric_refs?: { w: unknown; ac: unknown; ag: unknown } | null
  discrepancy?: { kind: 'missing' | 'zero' | 'shortfall' | 'ok'; shortfall_qty: number | null } | null
  coverage?: {
    status: 'covered' | 'partial' | 'missing' | 'over' | null
    group_count?: number
    groups: Array<{
      trim_group: string
      required: number
      required_source?: string | null
      received: number
      reference?: string | null
      confirmed?: boolean
      status: 'covered' | 'partial' | 'missing' | 'over'
    }>
  } | null
  cutting?: number | null
  cutting_target?: number | null
  sewing?: number | null
  sewing_target?: number | null
  checking?: number | null
  checking_target?: number | null
  stages?: {
    cutting: { qty: number | null; target: number | null; status: 'not_started' | 'in_progress' | 'complete' }
    sewing: { qty: number | null; target: number | null; status: 'not_started' | 'in_progress' | 'complete' }
    checking: { qty: number | null; target: number | null; status: 'not_started' | 'in_progress' | 'complete' }
  } | null
  tracker?: Tracker | null
  bom_match: 'unique' | 'ambiguous' | 'missing'
  bom_rows: number
  master_match: 'unique' | 'missing'
  warnings: string[]
}

export type ArticlesResponse = {
  articles: EngineArticle[]
  as_of: string | null
  version: string[] | null
}

type StatusResponse = { sources: Record<SourceRole, SourceStatus> }

import { supabase } from '../lib/supabase'

const BASE = (import.meta.env.VITE_ENGINE_API_URL ?? '').replace(/\/$/, '')
const RETRY_DELAYS = [500, 1000, 2000, 4000, 8000] as const

async function authHeaders(): Promise<Record<string, string>> {
  try {
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    return token ? { Authorization: `Bearer ${token}` } : {}
  } catch {
    return {}
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function request<T>(path: string, init: RequestInit = {}, options: { retry?: boolean } = {}): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase()
  const retry = options.retry ?? (method === 'GET' || method === 'HEAD')
  for (let attempt = 0; ; attempt++) {
    let res: Response
    try {
      res = await fetch(`${BASE}${path}`, {
        ...init,
        headers: { ...(await authHeaders()), ...(init.headers as Record<string, string> | undefined) },
      })
    } catch {
      if (retry && attempt < RETRY_DELAYS.length) {
        await wait(RETRY_DELAYS[attempt])
        continue
      }
      throw new Error('Unable to reach the server. The service may be waking up; please try again in a moment.')
    }
    if ((res.status === 502 || res.status === 504) && retry && attempt < RETRY_DELAYS.length) {
      await wait(RETRY_DELAYS[attempt])
      continue
    }
    if (!res.ok) {
      let detail = `Request failed (${res.status})`
      try {
        const body = await res.json() as { detail?: unknown }
        if (typeof body.detail === 'string') detail = body.detail
        else if (Array.isArray(body.detail) && body.detail.length) detail = String((body.detail[0] as { msg?: unknown }).msg ?? detail)
      } catch {
        /* ignore */
      }
      throw new Error(detail)
    }
    return res.json() as Promise<T>
  }
}

export async function uploadSource(role: SourceRole, file: File): Promise<SourceStatus> {
  const form = new FormData()
  form.set('role', role)
  form.set('file', file)
  return request<SourceStatus>('/api/upload', { method: 'POST', body: form }, { retry: true })
}

export async function setDriveLink(role: SourceRole, link: string): Promise<SourceStatus> {
  return request<SourceStatus>('/api/sources/drive', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role, link }),
  })
}

export async function setOneDriveLink(role: SourceRole, link: string): Promise<SourceStatus> {
  return request<SourceStatus>('/api/sources/onedrive', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ role, link }),
  })
}

function normalizeStatuses(res: StatusResponse | Record<SourceRole, SourceStatus>): Record<SourceRole, SourceStatus> {
  if (res && typeof res === 'object' && 'sources' in res) return (res as StatusResponse).sources
  return res as Record<SourceRole, SourceStatus>
}

export async function getStatuses(): Promise<Record<SourceRole, SourceStatus>> {
  return normalizeStatuses(await request<StatusResponse | Record<SourceRole, SourceStatus>>('/api/sources/status'))
}

export async function refreshSources(): Promise<Record<SourceRole, SourceStatus>> {
  return normalizeStatuses(await request<StatusResponse | Record<SourceRole, SourceStatus>>('/api/sources/refresh', { method: 'POST' }))
}

export async function fetchStatus(): Promise<TrimsStatus> {
  return request<TrimsStatus>('/api/trims/status')
}

export async function fetchArticles(): Promise<ArticlesResponse> {
  return request<ArticlesResponse>('/api/trims/articles')
}

export async function runRefresh(): Promise<{ job_id: string }> {
  return request<{ job_id: string }>('/api/trims/refresh', { method: 'POST' })
}

export type Receipt = {
  article_id: string
  trim_group: string
  qty: number
  reference: string
  entered_by: string
  confirmed: boolean
  confirmed_by: string | null
}

export async function listReceipts(): Promise<Receipt[]> {
  const res = await request<{ receipts: Receipt[] }>('/api/trims/receipts')
  return res.receipts
}

export async function addReceipt(input: { article_id: string; trim_group: string; qty: number; reference: string; confirm?: boolean }): Promise<Receipt> {
  const res = await request<{ receipt: Receipt }>('/api/trims/receipt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  return res.receipt
}

export type TrackerHistoryRow = {
  id: string
  key: string
  po: string
  buyer: string
  article: string
  alert: string
  label: string
  severity: string
  state: 'open' | 'resolved' | string
  first_seen: string
  last_checked: string
  ack_by: string
  ack_at: string
  resolved_at: string
  detail: string
}

export type TrackerSyncResult = {
  as_of: string | null
  history: TrackerHistoryRow[]
  open: number
  breach: number
  watch: number
  new: number
  trim_stages: Record<string, string>
}

export async function syncTrackerHistory(): Promise<TrackerSyncResult> {
  return request<TrackerSyncResult>('/api/trims/tracker/sync', { method: 'POST' })
}

export async function getTrackerHistory(): Promise<{ history: TrackerHistoryRow[]; overrides: Record<string, string> }> {
  return request<{ history: TrackerHistoryRow[]; overrides: Record<string, string> }>('/api/trims/tracker/history')
}

export async function downloadTrackerHistory(): Promise<Blob> {
  const res = await fetch(`${BASE}/api/trims/tracker/history.xlsx`, { headers: await authHeaders() })
  if (!res.ok) throw new Error(`Request failed (${res.status})`)
  return res.blob()
}

export async function uploadTrackerHistory(file: File): Promise<{ rows: number; overrides: number }> {
  const form = new FormData()
  form.set('file', file)
  return request<{ rows: number; overrides: number }>('/api/trims/tracker/history', { method: 'POST', body: form })
}

export async function confirmReceipt(input: { article_id: string; trim_group: string; reference: string }): Promise<Receipt> {
  const res = await request<{ receipt: Receipt }>('/api/trims/receipt/confirm', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
  return res.receipt
}
