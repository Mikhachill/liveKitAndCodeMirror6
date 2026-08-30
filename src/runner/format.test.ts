import { describe, expect, it } from 'vitest'
import { formatArgs, formatValue } from './format'

describe('formatValue', () => {
  it('строку верхнего уровня печатает без кавычек', () => {
    expect(formatValue('привет')).toBe('привет')
  })

  it('строку внутри структуры печатает в кавычках', () => {
    expect(formatValue(['привет'])).toBe('["привет"]')
  })

  it('печатает числа', () => {
    expect(formatValue(42)).toBe('42')
  })

  it('печатает NaN и бесконечность', () => {
    expect(formatValue(NaN)).toBe('NaN')
    expect(formatValue(Infinity)).toBe('Infinity')
  })

  it('различает null и undefined', () => {
    expect(formatValue(null)).toBe('null')
    expect(formatValue(undefined)).toBe('undefined')
  })

  it('печатает булевы значения', () => {
    expect(formatValue(true)).toBe('true')
  })

  it('печатает bigint с суффиксом', () => {
    expect(formatValue(10n)).toBe('10n')
  })

  it('печатает символ', () => {
    expect(formatValue(Symbol('метка'))).toBe('Symbol(метка)')
  })

  it('печатает функцию по имени', () => {
    function сумма() {}
    expect(formatValue(сумма)).toBe('[Function: сумма]')
  })

  it('печатает анонимную функцию', () => {
    expect(formatValue(() => {})).toBe('[Function: анонимная]')
  })

  it('печатает массив', () => {
    expect(formatValue([1, 2, 3])).toBe('[1, 2, 3]')
  })

  it('печатает пустой массив', () => {
    expect(formatValue([])).toBe('[]')
  })

  it('печатает объект', () => {
    expect(formatValue({ a: 1, b: 'два' })).toBe('{ a: 1, b: "два" }')
  })

  it('печатает пустой объект', () => {
    expect(formatValue({})).toBe('{}')
  })

  it('печатает вложенные структуры', () => {
    expect(formatValue({ список: [1, { x: 2 }] })).toBe('{ список: [1, { x: 2 }] }')
  })

  it('печатает Map', () => {
    expect(formatValue(new Map([['ключ', 1]]))).toBe('Map(1) { "ключ" => 1 }')
  })

  it('печатает Set', () => {
    expect(formatValue(new Set([1, 2]))).toBe('Set(2) { 1, 2 }')
  })

  it('печатает ошибку с именем и сообщением', () => {
    expect(formatValue(new TypeError('плохой тип'))).toBe('TypeError: плохой тип')
  })

  it('печатает Date в ISO-формате', () => {
    expect(formatValue(new Date('2024-01-02T03:04:05.000Z'))).toBe('2024-01-02T03:04:05.000Z')
  })

  it('печатает некорректную Date', () => {
    expect(formatValue(new Date('не дата'))).toBe('Invalid Date')
  })

  it('печатает имя конструктора для экземпляра класса', () => {
    class Точка {
      constructor(
        public x: number,
        public y: number,
      ) {}
    }
    expect(formatValue(new Точка(1, 2))).toBe('Точка { x: 1, y: 2 }')
  })

  it('печатает имя конструктора для пустого экземпляра класса', () => {
    class Пусто {}
    expect(formatValue(new Пусто())).toBe('Пусто {}')
  })

  it('не добавляет имя конструктора для объекта без прототипа', () => {
    const object = Object.create(null) as Record<string, unknown>
    object.a = 1
    expect(formatValue(object)).toBe('{ a: 1 }')
  })

  it('обрывает циклическую ссылку', () => {
    const цикл: Record<string, unknown> = {}
    цикл.сам = цикл
    expect(formatValue(цикл)).toBe('{ сам: [Circular] }')
  })

  it('обрывает слишком глубокую вложенность', () => {
    expect(formatValue({ a: { b: { c: { d: 1 } } } })).toBe('{ a: { b: { c: [Object] } } }')
  })
})

describe('formatArgs', () => {
  it('склеивает аргументы пробелом', () => {
    expect(formatArgs(['итого:', 5])).toBe('итого: 5')
  })

  it('на пустом списке даёт пустую строку', () => {
    expect(formatArgs([])).toBe('')
  })
})
