import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeWorker } from '../testing/fakeWorker'
import type { RunEvent } from './types'
import { runCode } from './runCode'

describe('runCode', () => {
  let worker: FakeWorker
  let workers: FakeWorker[]
  let events: RunEvent[]

  const spawnWorker = () => {
    worker = new FakeWorker()
    workers.push(worker)
    return worker
  }

  beforeEach(() => {
    vi.useFakeTimers()
    workers = []
    events = []
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const start = (code = 'console.log(1)', language: 'javascript' | 'typescript' = 'javascript') =>
    runCode(code, language, (e) => events.push(e), { spawnWorker })

  it('передаёт код воркеру', () => {
    start('console.log("привет")')
    expect(worker.posted).toEqual([{ code: 'console.log("привет")' }])
  })

  it('передаёт воркеру код без типов', () => {
    start('const x: number = 1', 'typescript')
    expect((worker.posted[0] as { code: string }).code).not.toContain(': number')
  })

  it('пробрасывает вывод воркера наружу', () => {
    start()
    worker.emit({ type: 'log', level: 'log', text: 'привет' })
    expect(events).toContainEqual({ type: 'log', level: 'log', text: 'привет' })
  })

  it('останавливает воркер после его завершения', () => {
    start()
    worker.emit({ type: 'done' })
    expect(worker.terminated).toBe(true)
  })

  it('передаёт наружу событие завершения', () => {
    start()
    worker.emit({ type: 'done' })
    expect(events.at(-1)).toEqual({ type: 'done' })
  })

  it('по истечении таймаута сообщает о превышении лимита', () => {
    start('while (true) {}')
    vi.advanceTimersByTime(5000)
    expect(events).toEqual([{ type: 'timeout' }, { type: 'done' }])
  })

  it('по истечении таймаута убивает воркер', () => {
    start('while (true) {}')
    vi.advanceTimersByTime(5000)
    expect(worker.terminated).toBe(true)
  })

  it('до истечения таймаута ничего не происходит', () => {
    start('while (true) {}')
    vi.advanceTimersByTime(4999)
    expect(events).toHaveLength(0)
  })

  it('после нормального завершения таймаут не срабатывает', () => {
    start()
    worker.emit({ type: 'done' })
    events.length = 0
    vi.advanceTimersByTime(10_000)
    expect(events).toHaveLength(0)
  })

  it('уважает заданный таймаут', () => {
    runCode('x', 'javascript', (e) => events.push(e), { spawnWorker, timeoutMs: 100 })
    vi.advanceTimersByTime(100)
    expect(events).toContainEqual({ type: 'timeout' })
  })

  it('cancel останавливает воркер', () => {
    const handle = start()
    handle.cancel()
    expect(worker.terminated).toBe(true)
  })

  it('после cancel события воркера игнорируются', () => {
    const handle = start()
    handle.cancel()
    worker.emit({ type: 'log', level: 'log', text: 'поздно' })
    expect(events).toHaveLength(0)
  })

  it('повторный done не дублирует событие завершения', () => {
    start()
    worker.emit({ type: 'done' })
    worker.emit({ type: 'done' })
    expect(events.filter((e) => e.type === 'done')).toHaveLength(1)
  })

  it('сбой воркера превращается в ошибку и завершение', () => {
    start()
    worker.fail(new Error('воркер упал'))
    expect(events.map((e) => e.type)).toEqual(['error', 'done'])
  })

  it('ошибка разбора кода не создаёт воркер', () => {
    runCode('const x = (', 'typescript', (e) => events.push(e), { spawnWorker })
    expect(workers).toHaveLength(0)
  })

  it('ошибка разбора кода сообщается и завершает запуск', () => {
    runCode('const x = (', 'typescript', (e) => events.push(e), { spawnWorker })
    expect(events.map((e) => e.type)).toEqual(['error', 'done'])
  })

  it('каждый запуск создаёт новый воркер', () => {
    start()
    start()
    expect(workers).toHaveLength(2)
  })
})
