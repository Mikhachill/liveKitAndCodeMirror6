import { describe, expect, it } from 'vitest'
import type { RunEvent } from './types'
import { executeCode } from './execute'

async function run(code: string): Promise<RunEvent[]> {
  const events: RunEvent[] = []
  await executeCode(code, (event) => events.push(event))
  return events
}

describe('executeCode', () => {
  it('пробрасывает console.log', async () => {
    expect(await run('console.log("привет")')).toContainEqual({
      type: 'log',
      level: 'log',
      text: 'привет',
    })
  })

  it('различает уровни вывода', async () => {
    const events = await run('console.warn("ай"); console.error("беда")')
    expect(events).toContainEqual({ type: 'log', level: 'warn', text: 'ай' })
    expect(events).toContainEqual({ type: 'log', level: 'error', text: 'беда' })
  })

  it('склеивает несколько аргументов', async () => {
    expect(await run('console.log("итого:", 5)')).toContainEqual({
      type: 'log',
      level: 'log',
      text: 'итого: 5',
    })
  })

  it('форматирует объекты, а не печатает [object Object]', async () => {
    expect(await run('console.log({ a: 1 })')).toContainEqual({
      type: 'log',
      level: 'log',
      text: '{ a: 1 }',
    })
  })

  it('сообщает о синхронной ошибке', async () => {
    const events = await run('throw new Error("сломалось")')
    const error = events.find((e) => e.type === 'error')
    expect(error).toMatchObject({ type: 'error', message: 'Error: сломалось' })
  })

  it('прикладывает стек к ошибке', async () => {
    const events = await run('throw new Error("со стеком")')
    const error = events.find((e) => e.type === 'error') as { stack?: string }
    expect(error.stack).toBeTruthy()
  })

  it('сообщает об обращении к неизвестной переменной', async () => {
    const events = await run('несуществующая()')
    expect(events.find((e) => e.type === 'error')).toMatchObject({
      message: expect.stringContaining('ReferenceError'),
    })
  })

  it('всегда завершает выполнение событием done', async () => {
    const events = await run('console.log(1)')
    expect(events.at(-1)).toEqual({ type: 'done' })
  })

  it('шлёт done ровно один раз, даже при ошибке', async () => {
    const events = await run('throw new Error("раз")')
    expect(events.filter((e) => e.type === 'done')).toHaveLength(1)
  })

  it('поддерживает await внутри кода', async () => {
    const events = await run('const v = await Promise.resolve(7); console.log(v)')
    expect(events).toContainEqual({ type: 'log', level: 'log', text: '7' })
  })

  it('сообщает об отклонённом промисе', async () => {
    const events = await run('await Promise.reject(new Error("отказ"))')
    expect(events.find((e) => e.type === 'error')).toMatchObject({
      message: 'Error: отказ',
    })
  })

  it('возвращает console в исходное состояние', async () => {
    const original = console.log
    await run('console.log("подмена")')
    expect(console.log).toBe(original)
  })

  it('возвращает console в исходное состояние даже после ошибки', async () => {
    const original = console.log
    await run('throw new Error("ой")')
    expect(console.log).toBe(original)
  })

  it('пустой код завершается без ошибок', async () => {
    expect(await run('')).toEqual([{ type: 'done' }])
  })
})
