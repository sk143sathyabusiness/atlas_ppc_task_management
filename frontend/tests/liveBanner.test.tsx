// @vitest-environment jsdom
import { render, screen, fireEvent } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { LiveBanner } from '../src/components/LiveBanner'
import { StaleChip } from '../src/components/StaleChip'

describe('LiveBanner', () => {
  it('renders reconnecting state with retry count', () => {
    render(<LiveBanner state="reconnecting" staleUpstream={false} retryCount={2} paused={false} onRefresh={() => {}} intervalMs={60000} onIntervalChange={() => {}} />)
    expect(screen.getByText(/Reconnecting/)).toBeTruthy()
    expect(screen.getByText(/attempt 2/)).toBeTruthy()
  })

  it('renders upstream changed banner and refresh action', () => {
    const onRefresh = vi.fn()
    render(<LiveBanner state="live" staleUpstream={true} retryCount={0} paused={false} onRefresh={onRefresh} intervalMs={60000} onIntervalChange={() => {}} />)
    expect(screen.getByText(/changed upstream/i)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /refresh/i }))
    expect(onRefresh).toHaveBeenCalled()
  })
})

describe('StaleChip', () => {
  it('shows stale age', () => {
    const now = Date.parse('2026-12-25T12:00:00Z')
    const last = new Date(now - 16 * 60_000).toISOString()
    render(<StaleChip lastSynced={last} hasDocument={true} stale={true} error={null} now={now} />)
    expect(screen.getByText(/Stale 16m/)).toBeTruthy()
  })

  it('shows error', () => {
    render(<StaleChip lastSynced={null} hasDocument={true} stale={false} error="boom" />)
    expect(screen.getByText('Error')).toBeTruthy()
  })

  it('shows fresh when not stale', () => {
    render(<StaleChip lastSynced={new Date().toISOString()} hasDocument={true} stale={false} error={null} />)
    expect(screen.getByText('Fresh')).toBeTruthy()
  })
})
