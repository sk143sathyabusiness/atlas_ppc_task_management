import { fireEvent, render, screen, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, expect, it, vi } from 'vitest'
import { TasksPage } from '../src/pages/TasksPage'
import { ReportsPage } from '../src/pages/ReportsPage'
import * as tasks from '../src/production/tasks'
import { useProfile } from '../src/hooks/useProfile'

const articles = Array.from({ length: 501 }, (_, i) => ({
  id: `a${i}`, buyer: 'Marlin', po: `PO-${1000+i}`, article: `Linen ${i}`, ordered: 120,
  cutting: 80, pp: '2026-12-10', ex_factory: '2026-12-31', packed: 0, shipped: 0,
}))
vi.mock('../src/hooks/useLiveUpdate', () => ({ useLiveUpdate: () => ({
  state: 'live', intervalMs: 60000, data: { articles, as_of: '2026-12-25' },
}) }))
vi.mock('../src/hooks/useProfile', () => ({ useProfile: vi.fn() }))
vi.mock('../src/production/notify', () => ({ notifyEvent: vi.fn(), taskReleasedEventKey: (id: string) => id }))
vi.mock('../src/production/tasks', () => ({
  listStaff: async () => [
    { id:'s1', name:'Ann', department:'cutting', factory:'F1', location:'L1', active:true },
    { id:'s2', name:'Vijay', department:'cutting', factory:'F1', location:'L1', active:true, is_hod:true },
  ], listAssignments: vi.fn(), saveAssignment: vi.fn(), releaseAssignment: vi.fn(),
}))

const draft: tasks.Assignment = { id:'t1', article_id:'a500', department:'cutting', factory:'F1', location:'L1',
  assignee_id:'s1', assignee_name:'Ann', resolution_path:'employee', status:'draft', eta:'2026-12-30' }
beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(useProfile).mockReturnValue({ data: { id:'p', role:'ppc', status:'approved' } } as ReturnType<typeof useProfile>)
  vi.mocked(tasks.listAssignments).mockResolvedValue([draft])
})
function mount(page: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(<MemoryRouter><QueryClientProvider client={client}>{page}</QueryClientProvider></MemoryRouter>)
}

it('defaults assignments to the current plan and keeps earlier work accessible', async () => {
  vi.mocked(tasks.listAssignments).mockResolvedValue([draft, { ...draft, id:'t-old', article_id:'old', note:'Previous order' }])
  mount(<TasksPage />)
  expect(await screen.findByText('Linen 500')).toBeVisible()
  expect(screen.queryByText('Previous order')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Show all records' }))
  expect(screen.getByText('Previous order')).toBeVisible()
})

it('finds an article beyond the first 500 and saves its ETA before release', async () => {
  vi.mocked(tasks.listAssignments).mockResolvedValue([])
  vi.mocked(tasks.saveAssignment).mockImplementation(async () => {
    vi.mocked(tasks.listAssignments).mockResolvedValue([draft])
    return 't1'
  })
  mount(<TasksPage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Create task' }))
  const panel = within(await screen.findByRole('dialog'))
  fireEvent.change(panel.getByRole('searchbox'), { target:{value:'PO-1500'} })
  fireEvent.click(panel.getByRole('button', {name:/Linen 500/}))
  fireEvent.change(panel.getByLabelText('Factory'), { target: {value:'F1'} })
  fireEvent.change(panel.getByLabelText('Location'), { target: {value:'L2'} })
  expect(await panel.findByText('Vijay')).toBeVisible()
  fireEvent.change(panel.getByLabelText('Location'), { target: {value:'L1'} })
  expect(panel.getByText('Ann')).toBeVisible()
  fireEvent.change(panel.getByLabelText('ETA'), { target: {value:'2026-12-30'} })
  fireEvent.click(panel.getByRole('button', {name:'Save draft'}))
  expect(await panel.findByRole('button', {name:'Release task'})).toBeEnabled()
  expect(tasks.saveAssignment).toHaveBeenCalledWith(expect.objectContaining({ article_id:'a500', department:'cutting', factory:'F1', location:'L1', eta:'2026-12-30' }))
  expect(tasks.releaseAssignment).not.toHaveBeenCalled()
})

it('keeps the filtered report in place when reviewing and releasing a saved draft', async () => {
  mount(<ReportsPage />)
  const search = await screen.findByRole('searchbox')
  fireEvent.change(search, { target:{value:'PO-1500'} })
  expect(screen.queryByText('Linen 0')).toBeNull()
  fireEvent.click(await screen.findByRole('button', {name:/Review.*cutting/i}))
  const panel = within(screen.getByRole('dialog'))
  expect(panel.getByText('Linen 500')).toBeVisible()
  expect(panel.getByText('Ann')).toBeVisible()
  vi.mocked(tasks.releaseAssignment).mockImplementation(async () => {
    vi.mocked(tasks.listAssignments).mockResolvedValue([{...draft, status:'released'}])
  })
  fireEvent.click(panel.getByRole('button', {name:'Release task'}))
  expect(await screen.findByText(/Task released/)).toBeVisible()
  expect(tasks.releaseAssignment).toHaveBeenCalledWith('t1')
  expect(search).toHaveValue('PO-1500')
  expect(screen.getByRole('button',{name:'Export CSV'})).toBeEnabled()
  expect(screen.queryByRole('button',{name:/Review.*cutting/i})).toBeNull()
})

it('blocks release when a different planner changed the reviewed draft', async () => {
  mount(<TasksPage />)
  fireEvent.click(await screen.findByRole('button', {name:'Review'}))
  vi.mocked(tasks.listAssignments).mockResolvedValue([{...draft, eta:'2026-12-31', updated_at:'2026-12-26T15:00:00Z'}])
  fireEvent.click(screen.getByRole('button', {name:'Release task'}))
  expect(await screen.findByRole('alert')).toHaveTextContent(/changed/i)
  expect(tasks.releaseAssignment).not.toHaveBeenCalled()
})

it('locks the article and department when editing a reviewed draft', async () => {
  mount(<TasksPage />)
  fireEvent.click(await screen.findByRole('button', {name:'Review'}))
  fireEvent.click(screen.getByRole('button', {name:'Edit draft'}))
  const form = within(screen.getByRole('dialog'))
  expect(await form.findByLabelText('ETA')).toHaveValue('2026-12-30')
  expect(form.getByLabelText('Department')).toBeDisabled()
  expect(form.queryByRole('button',{name:'Change'})).toBeNull()
})

it('keeps articles visible when task data fails instead of claiming there are no assignments', async () => {
  vi.mocked(tasks.listAssignments).mockRejectedValue(new Error('Task service offline'))
  mount(<ReportsPage />)
  expect(await screen.findByRole('alert')).toHaveTextContent(/Task service offline/)
  expect(screen.getByText('Linen 0')).toBeVisible()
  expect(screen.queryByRole('button',{name:/Create task/})).toBeNull()
})

it('keeps review and creation controls away from assignees', async () => {
  vi.mocked(useProfile).mockReturnValue({ data:{ id:'s1', status:'approved', role:'member' } } as ReturnType<typeof useProfile>)
  vi.mocked(tasks.listAssignments).mockResolvedValue([draft,{...draft,id:'t2',article_id:'a2',status:'released'}])
  mount(<TasksPage />)
  expect(await screen.findByText('Linen 2')).toBeVisible()
  expect(screen.queryByText('Linen 500')).toBeNull()
  expect(screen.queryByRole('button',{name:/Create task|Review|Release task/})).toBeNull()
})
