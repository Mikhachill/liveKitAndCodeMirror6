import { describe, expect, it } from 'vitest'
import { DEFAULT_ROLE, ROLE_LABELS, parseRole } from './role'

describe('parseRole', () => {
  it('читает роль собеседующего', () => {
    expect(parseRole(JSON.stringify({ role: 'interviewer' }))).toBe('interviewer')
  })

  it('читает роль кандидата', () => {
    expect(parseRole(JSON.stringify({ role: 'candidate' }))).toBe('candidate')
  })

  it('на пустых metadata отдаёт роль по умолчанию', () => {
    expect(parseRole(undefined)).toBe(DEFAULT_ROLE)
    expect(parseRole('')).toBe(DEFAULT_ROLE)
  })

  it('на битом JSON отдаёт роль по умолчанию', () => {
    expect(parseRole('{не json')).toBe(DEFAULT_ROLE)
  })

  it('на неизвестной роли отдаёт роль по умолчанию', () => {
    expect(parseRole(JSON.stringify({ role: 'админ' }))).toBe(DEFAULT_ROLE)
  })

  it('на metadata без поля роли отдаёт роль по умолчанию', () => {
    expect(parseRole(JSON.stringify({ другое: 1 }))).toBe(DEFAULT_ROLE)
  })

  it('у каждой роли есть подпись для интерфейса', () => {
    expect(ROLE_LABELS.interviewer).toBe('Собеседующий')
    expect(ROLE_LABELS.candidate).toBe('Кандидат')
  })
})
