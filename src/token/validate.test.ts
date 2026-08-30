import { describe, expect, it } from 'vitest'
import { MAX_FIELD_LENGTH, validateTokenParams } from './validate'

describe('validateTokenParams', () => {
  it('принимает обычные значения', () => {
    expect(validateTokenParams({ room: 'interview-42', name: 'Михаил' })).toEqual({
      ok: true,
      value: { room: 'interview-42', name: 'Михаил' },
    })
  })

  it('обрезает пробелы по краям', () => {
    const result = validateTokenParams({ room: '  комната  ', name: ' Имя ' })
    expect(result).toEqual({ ok: true, value: { room: 'комната', name: 'Имя' } })
  })

  it('отклоняет отсутствующую комнату', () => {
    expect(validateTokenParams({ name: 'Михаил' })).toMatchObject({ ok: false })
  })

  it('отклоняет пустую комнату', () => {
    expect(validateTokenParams({ room: '   ', name: 'Михаил' })).toMatchObject({ ok: false })
  })

  it('отклоняет отсутствующее имя', () => {
    expect(validateTokenParams({ room: 'комната' })).toMatchObject({ ok: false })
  })

  it('сообщение об ошибке на русском и называет поле', () => {
    const result = validateTokenParams({ room: '', name: 'Михаил' })
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('комнат') })
  })

  it('отклоняет слишком длинное значение', () => {
    const long = 'а'.repeat(MAX_FIELD_LENGTH + 1)
    expect(validateTokenParams({ room: long, name: 'Михаил' })).toMatchObject({ ok: false })
  })

  it('принимает значение ровно предельной длины', () => {
    const exact = 'а'.repeat(MAX_FIELD_LENGTH)
    expect(validateTokenParams({ room: exact, name: 'Михаил' })).toMatchObject({ ok: true })
  })

  it('отклоняет управляющие и служебные символы', () => {
    expect(validateTokenParams({ room: 'ком/ната', name: 'Михаил' })).toMatchObject({ ok: false })
    expect(validateTokenParams({ room: 'комната', name: '<script>' })).toMatchObject({ ok: false })
  })

  it('разрешает буквы, цифры, пробел, дефис и подчёркивание', () => {
    expect(validateTokenParams({ room: 'interview_42-b', name: 'Иван Петров' })).toMatchObject({
      ok: true,
    })
  })

  it('отклоняет null', () => {
    expect(validateTokenParams({ room: null, name: null })).toMatchObject({ ok: false })
  })
})
