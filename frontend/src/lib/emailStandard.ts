export const ATLAS_DOMAIN = 'atlas.com'

export interface DeptLite {
  name: string
  code: string
}

export function slug(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

// The name part of a mail id carries letters only - no numbers.
export function nameSlug(value: string): string {
  return slug(value)
    .replace(/\d+/g, '')
    .replace(/^_+|_+$/g, '')
}

export function isPpcDepartment(department: DeptLite | null | undefined): boolean {
  return slug(department?.name ?? '') === 'ppc'
}

// Required local-part ending: "_ppc" for the PPC department, otherwise
// "_<department>_<code>" (e.g. "_cutting_a3").
export function expectedSuffix(department: DeptLite | null | undefined): string | null {
  if (!department) return null
  if (isPpcDepartment(department)) return '_ppc'
  return `_${slug(department.name)}_${slug(department.code)}`
}

export function standardEmail(fullName: string, department: DeptLite | null | undefined): string | null {
  const name = nameSlug(fullName ?? '')
  const suffix = expectedSuffix(department)
  if (!name || !suffix) return null
  return `${name}${suffix}@${ATLAS_DOMAIN}`
}

export interface EmailCheck {
  ok: boolean
  reason?: string
  suggestion: string | null
}

// Polite validation of a mail id against the Atlas standard.
export function checkEmail(email: string, department: DeptLite | null | undefined, fullName = ''): EmailCheck {
  const suggestion = standardEmail(fullName, department)
  const value = email.trim().toLowerCase()
  if (!value) return { ok: false, suggestion }
  if (!value.endsWith(`@${ATLAS_DOMAIN}`)) {
    return { ok: false, reason: `Only @${ATLAS_DOMAIN} mail ids are accepted.`, suggestion }
  }
  const suffix = expectedSuffix(department)
  if (suffix) {
    const local = value.split('@')[0]
    if (!local.endsWith(suffix)) {
      return {
        ok: false,
        reason: `For ${department!.name}, the mail id should end with "${suffix}".`,
        suggestion,
      }
    }
    const namePart = local.slice(0, -suffix.length)
    if (/\d/.test(namePart)) {
      return {
        ok: false,
        reason: 'The name part should not contain numbers.',
        suggestion,
      }
    }
  }
  return { ok: true, suggestion }
}

// PPC managers belong to the PPC department - returns a polite conflict message.
export function roleDepartmentConflict(role: string, department: DeptLite | null | undefined): string | null {
  if (role === 'ppc' && department && !isPpcDepartment(department)) {
    return `PPC managers belong to the PPC department. Choose the PPC department, or another role for ${department.name}.`
  }
  return null
}
