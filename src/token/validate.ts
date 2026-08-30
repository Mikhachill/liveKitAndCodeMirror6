export const MAX_FIELD_LENGTH = 64

const ALLOWED = /^[\p{L}\p{N} _-]+$/u

export interface TokenParams {
  room: string
  name: string
}

export type ValidationResult =
  | { ok: true; value: TokenParams }
  | { ok: false; error: string }

function checkField(value: string | null | undefined, label: string): string | null {
  const trimmed = (value ?? '').trim()
  if (trimmed.length === 0) return `Не указано поле «${label}»`
  if (trimmed.length > MAX_FIELD_LENGTH) {
    return `Поле «${label}» длиннее ${MAX_FIELD_LENGTH} символов`
  }
  if (!ALLOWED.test(trimmed)) {
    return `Поле «${label}» содержит недопустимые символы`
  }
  return null
}

export function validateTokenParams(input: {
  room?: string | null
  name?: string | null
}): ValidationResult {
  const roomError = checkField(input.room, 'название комнаты')
  if (roomError) return { ok: false, error: roomError }
  const nameError = checkField(input.name, 'имя участника')
  if (nameError) return { ok: false, error: nameError }
  return {
    ok: true,
    value: { room: (input.room as string).trim(), name: (input.name as string).trim() },
  }
}
