import type { Role } from '../token/createToken'

export const DEFAULT_ROLE: Role = 'interviewer'

export const ROLE_LABELS: Record<Role, string> = {
  interviewer: 'Собеседующий',
  candidate: 'Кандидат',
}

export function parseRole(metadata: string | undefined | null): Role {
  if (!metadata) return DEFAULT_ROLE
  try {
    const parsed = JSON.parse(metadata) as { role?: unknown }
    return parsed.role === 'candidate' || parsed.role === 'interviewer'
      ? parsed.role
      : DEFAULT_ROLE
  } catch {
    return DEFAULT_ROLE
  }
}
