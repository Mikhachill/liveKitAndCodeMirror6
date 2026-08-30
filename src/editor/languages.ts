import { javascript } from '@codemirror/lang-javascript'
import type { Extension } from '@codemirror/state'
import type { Language } from '../runner/types'

export const LANGUAGES: Language[] = ['javascript', 'typescript']

export const LANGUAGE_LABELS: Record<Language, string> = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
}

export function isLanguage(value: string): value is Language {
  return (LANGUAGES as string[]).includes(value)
}

export function languageExtension(language: Language): Extension {
  return javascript({ typescript: language === 'typescript' })
}
