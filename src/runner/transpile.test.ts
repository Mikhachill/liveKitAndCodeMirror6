import { describe, expect, it } from 'vitest'
import { transpile } from './transpile'

describe('transpile', () => {
  it('возвращает JavaScript без изменений', () => {
    const code = 'const x = 1\nconsole.log(x)'
    expect(transpile(code, 'javascript')).toBe(code)
  })

  it('срезает аннотацию типа переменной', () => {
    const result = transpile('const x: number = 1', 'typescript')
    expect(result).toContain('const x')
    expect(result).not.toContain(': number')
  })

  it('срезает типы параметров и возвращаемого значения', () => {
    const result = transpile('function f(a: string): string { return a }', 'typescript')
    expect(result).not.toContain('string')
  })

  it('убирает объявление интерфейса', () => {
    const result = transpile('interface Точка { x: number }\nconst t = 1', 'typescript')
    expect(result).not.toContain('interface')
    expect(result).toContain('const t = 1')
  })

  it('убирает объявление типа', () => {
    const result = transpile('type Имя = string\nconst n = 1', 'typescript')
    expect(result).not.toContain('type Имя')
  })

  it('сохраняет исполняемый код перечисления', () => {
    const result = transpile('enum Цвет { Красный }\nconsole.log(Цвет.Красный)', 'typescript')
    expect(result).toContain('Цвет')
  })

  it('не проверяет типы: заведомо неверное присваивание проходит', () => {
    expect(() => transpile('const x: number = "строка"', 'typescript')).not.toThrow()
  })

  it('на синтаксической ошибке бросает понятное исключение', () => {
    expect(() => transpile('const x = (', 'typescript')).toThrow(/Ошибка разбора кода/)
  })

  it('пустой код остаётся пустым', () => {
    expect(transpile('', 'typescript').trim()).toBe('')
  })
})
