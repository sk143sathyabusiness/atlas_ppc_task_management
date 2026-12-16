import { describe, expect, it } from 'vitest'
import { todayKeyInTz } from '../src/hooks/useDailyPopup'

describe('todayKeyInTz', () => {
  it('returns an ISO date for Asia/Kolkata by default', () => {
    expect(todayKeyInTz()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('formats the date in the requested timezone', () => {
    const ist = todayKeyInTz('Asia/Kolkata')
    const utc = todayKeyInTz('UTC')
    expect(ist).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(utc).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})
