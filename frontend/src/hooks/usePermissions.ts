import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Permission, UserPermission } from '../lib/types'
import { supabase } from '../lib/supabase'
import { useProfile } from './useProfile'

export function usePermissionCatalog() {
  return useQuery({
    queryKey: ['permissions', 'catalog'],
    staleTime: 5 * 60 * 1000,
    queryFn: async (): Promise<Permission[]> => {
      const { data, error } = await supabase.from('permissions').select('*').order('group_name').order('label')
      if (error) throw error
      return data as Permission[]
    },
  })
}

// Effective rights of the signed-in user: role defaults from the catalog plus
// explicit grants. Master admin always holds everything.
export function useMyPermissions() {
  const { data: profile, isLoading: profileLoading } = useProfile()
  const { data: catalog, isLoading: catalogLoading } = usePermissionCatalog()
  const { data: grants, isLoading: grantsLoading } = useQuery({
    queryKey: ['permissions', 'mine', profile?.id],
    enabled: !!profile,
    queryFn: async (): Promise<string[]> => {
      const { data, error } = await supabase
        .from('user_permissions')
        .select('permission')
        .eq('user_id', profile!.id)
      if (error) throw error
      return (data ?? []).map((r) => r.permission as string)
    },
  })

  const effective = new Set<string>()
  if (profile && catalog) {
    if (profile.role === 'master_admin') {
      for (const p of catalog) effective.add(p.code)
    } else {
      for (const p of catalog) if (p.default_roles.includes(profile.role)) effective.add(p.code)
      for (const g of grants ?? []) effective.add(g)
    }
  }

  return {
    effective,
    has: (code: string) => effective.has(code),
    isLoading: profileLoading || catalogLoading || grantsLoading,
  }
}

// Every right that can only be used from inside the Admin area. Holding any
// of them opens the area, not just the explicit admin.access right.
// People-management rights are NOT here: they use the separate People page.
const ADMIN_AREA_PERMISSIONS = [
  'admin.access',
  'permissions.manage',
  'logs.view',
  'departments.manage',
  'calendar.manage',
  'escalation.manage',
]

// Rights that unlock the People page (the shadow of Admin user management).
export const PEOPLE_PERMISSIONS = [
  'users.add',
  'users.approve',
  'users.role',
  'users.department',
  'users.remove',
]

export function usePeopleAccess() {
  const { has, isLoading } = useMyPermissions()
  return {
    canSeePeople: PEOPLE_PERMISSIONS.some((code) => has(code)),
    isLoading,
  }
}

export function useAdminAreaAccess() {
  const { has, isLoading } = useMyPermissions()
  return {
    canEnterAdmin: ADMIN_AREA_PERMISSIONS.some((code) => has(code)),
    isLoading,
  }
}

export function useAllUserPermissions() {  return useQuery({
    queryKey: ['permissions', 'all'],
    queryFn: async (): Promise<UserPermission[]> => {
      const { data, error } = await supabase.from('user_permissions').select('*')
      if (error) throw error
      return data as UserPermission[]
    },
  })
}

export function useGrantPermission() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ userId, permission }: { userId: string; permission: string }) => {
      const { data: user } = await supabase.auth.getUser()
      const { error } = await supabase
        .from('user_permissions')
        .insert({ user_id: userId, permission, granted_by: user.user?.id })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['permissions'] }),
  })
}

export function useRevokePermission() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ userId, permission }: { userId: string; permission: string }) => {
      const { error } = await supabase
        .from('user_permissions')
        .delete()
        .eq('user_id', userId)
        .eq('permission', permission)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['permissions'] }),
  })
}
