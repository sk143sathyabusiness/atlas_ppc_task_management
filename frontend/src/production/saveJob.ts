import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import type { Article } from './import'

export type SaveRow = {
  title: string
  buyer: string
  po: string
  quantity: number
  department_id: string
  planned_start: string | null
  planned_end: string | null
  priority: number
  identity: string
  article: Article
}

export type SaveJobState = {
  state: 'idle' | 'running' | 'done' | 'error'
  total: number
  processed: number
  created: number
  updated: number
  cancelled: boolean
  failed: string[]
  error: string | null
}

const IDLE: SaveJobState = {
  state: 'idle',
  total: 0,
  processed: 0,
  created: 0,
  updated: 0,
  cancelled: false,
  failed: [],
  error: null,
}

let current: SaveJobState = IDLE
let cancelFlag = false
const listeners = new Set<() => void>()

function emit(next: SaveJobState) {
  current = next
  for (const listener of listeners) listener()
}

export function getSaveJob() {
  return current
}

export function subscribeSaveJob(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function cancelSaveJob() {
  cancelFlag = true
}

export function resetSaveJob() {
  if (current.state === 'running') return
  emit(IDLE)
}

/** Run the import loop in the background. The loop lives outside React, so it
 *  keeps running when the page changes view or the user navigates away. */
export async function startSaveJob(rows: SaveRow[], userId: string) {
  if (current.state === 'running') return
  cancelFlag = false
  const unique: SaveRow[] = []
  const seen = new Set<string>()
  for (const row of rows) {
    if (seen.has(row.identity)) continue
    seen.add(row.identity)
    unique.push(row)
  }
  emit({ ...IDLE, state: 'running', total: unique.length })

  let created = 0
  let updated = 0
  const failed: string[] = []
  const existing = new Map<string, { id: string; version: number; identity_key: string | null }>()

  try {
    const keys = unique.map((r) => r.identity)
    for (let i = 0; i < keys.length; i += 200) {
      if (cancelFlag) break
      const chunk = keys.slice(i, i + 200)
      const { data, error: qErr } = await supabase
        .from('production_lines')
        .select('id, version, identity_key')
        .in('identity_key', chunk)
      if (qErr) throw qErr
      for (const row of data ?? []) {
        existing.set(String(row.identity_key), row as { id: string; version: number; identity_key: string | null })
      }
    }

    let processed = 0
    for (const c of unique) {
      if (cancelFlag) break
      try {
        const ex = existing.get(c.identity)
        const data = {
          buyer: c.buyer,
          po: c.po,
          identity: c.identity,
          ordered: c.quantity,
          pp: c.planned_start,
          ex: c.planned_end,
          designNo: c.article.designNo,
          design: c.article.design,
          article: c.article.article,
          product: c.article.product,
          size: c.article.size,
          colour: c.article.colour,
          process: c.article.process,
        }
        const cmd = ex
          ? { request: crypto.randomUUID(), op: 'import', line: ex.id, version: ex.version, note: 'reimport from meeting file', data, identity: c.identity }
          : { request: crypto.randomUUID(), op: 'import', identity: c.identity, data, version: 1 }

        const { error: rpcError, data: lineId } = await supabase.rpc('production_apply', { cmd })
        if (rpcError) {
          failed.push(`${c.po}: ${rpcError.message}`)
        } else if (ex) {
          updated++
        } else {
          existing.set(c.identity, { id: String(lineId), version: 1, identity_key: c.identity })
          const { error: taskError } = await supabase.from('tasks').insert({
            title: c.title,
            style_ref: c.po,
            quantity: c.quantity,
            department_id: c.department_id,
            created_by: userId,
            priority: c.priority,
            planned_start: c.planned_start,
            planned_end: c.planned_end,
          })
          if (taskError) failed.push(`${c.po}: ${taskError.message}`)
          else created++
        }
      } catch (err) {
        failed.push(`${c.po}: ${err instanceof Error ? err.message : 'Unknown error'}`)
      }
      processed++
      emit({ ...current, processed, created, updated, failed: [...failed] })
      // Yield to the browser so the page stays responsive between rows.
      await new Promise((resolve) => setTimeout(resolve, 0))
    }

    emit({ ...current, state: 'done', processed: current.processed, created, updated, cancelled: cancelFlag, failed: [...failed] })
  } catch (err) {
    emit({ ...current, state: 'error', error: err instanceof Error ? err.message : 'Save failed', created, updated, failed: [...failed] })
  }
}

export function useSaveJob() {
  const [job, setJob] = useState<SaveJobState>(() => getSaveJob())
  useEffect(() => {
    setJob(getSaveJob())
    return subscribeSaveJob(() => setJob(getSaveJob()))
  }, [])
  return job
}
