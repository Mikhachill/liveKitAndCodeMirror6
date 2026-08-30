import { transform } from 'sucrase'
import type { Language } from './types'

export function transpile(code: string, language: Language): string {
  if (language === 'javascript') return code
  try {
    return transform(code, {
      transforms: ['typescript'],
      disableESTransforms: true,
    }).code
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(`Ошибка разбора кода: ${message}`)
  }
}
