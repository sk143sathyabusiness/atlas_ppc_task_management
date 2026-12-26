import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useProfile } from './useProfile'
import { useLiveUpdate } from './useLiveUpdate'
import { listAssignments, type Assignment } from '../production/tasks'
import type { EngineArticle } from '../production/engineClient'

export const departments = ['cutting', 'sewing', 'checking', 'trims', 'packing', 'warehouse']
const noArticles: EngineArticle[] = []
const noTasks: Assignment[] = []

export function matchesArticle(article: EngineArticle | undefined, term: string) {
  return !!article && [article.buyer, article.po, article.article, article.design, article.design_no,
    article.size, article.colour, article.process, article.id].join(' ').toLowerCase().includes(term.trim().toLowerCase())
}

export function useTaskDesk() {
  const live = useLiveUpdate()
  const articles = live.data?.articles ?? noArticles
  const { data: profile } = useProfile()
  const manager = profile?.status === 'approved' && ['ppc', 'admin', 'master_admin', 'management'].includes(profile.role)
  const query = useQuery({
    queryKey: ['ppc-assignments', profile?.id, manager],
    queryFn: () => listAssignments(manager ? undefined : 'released'),
    enabled: profile?.status === 'approved',
    retry: false,
  })
  const tasks = useMemo(() => {
    const rows = query.data ?? noTasks
    return manager ? rows : rows.filter(row => row.status === 'released')
  }, [manager, query.data])
  const byArticle = useMemo(() => {
    const index = new Map<string, Assignment[]>()
    for (const task of tasks) {
      const group = index.get(task.article_id) ?? []
      group.push(task)
      index.set(task.article_id, group)
    }
    return index
  }, [tasks])
  const articleMap = useMemo(() => new Map(articles.map(a => [a.id, a])), [articles])
  const [panel, setPanel] = useState<{ articleId?: string; review?: Assignment } | null>(null)
  const [message, setMessage] = useState('')
  function open(articleId?: string, review?: Assignment) {
    setMessage('')
    setPanel({ articleId, review })
  }
  const ready = query.isSuccess
  return { live, articles, tasks, byArticle, articleMap, profile, manager, query, ready, panel,
    canManage: manager && ready, open, message, close: (notice = '') => { setPanel(null); setMessage(notice) } }
}

export type TaskDesk = ReturnType<typeof useTaskDesk>
