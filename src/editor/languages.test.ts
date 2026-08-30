import { describe, expect, it } from 'vitest'
import { LANGUAGES, LANGUAGE_LABELS, isLanguage, languageExtension } from './languages'

describe('языки', () => {
  it('поддерживает ровно JavaScript и TypeScript', () => {
    expect(LANGUAGES).toEqual(['javascript', 'typescript'])
  })

  it('у каждого языка есть подпись для интерфейса', () => {
    expect(LANGUAGE_LABELS.javascript).toBe('JavaScript')
    expect(LANGUAGE_LABELS.typescript).toBe('TypeScript')
  })

  it('распознаёт известный язык', () => {
    expect(isLanguage('typescript')).toBe(true)
  })

  it('отвергает неизвестный язык', () => {
    expect(isLanguage('python')).toBe(false)
  })

  it('отдаёт расширение CodeMirror для каждого языка', () => {
    expect(languageExtension('javascript')).toBeDefined()
    expect(languageExtension('typescript')).toBeDefined()
  })
})
