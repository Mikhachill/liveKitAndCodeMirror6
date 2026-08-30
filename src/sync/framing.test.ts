import { beforeEach, describe, expect, it } from 'vitest'
import { FRAME_HEADER_SIZE, MAX_PAYLOAD, Reassembler, frame } from './framing'

const bytes = (n: number, fill = 7) => new Uint8Array(n).fill(fill)

describe('frame', () => {
  it('короткое сообщение помещается в один кадр', () => {
    expect(frame(bytes(10))).toHaveLength(1)
  })

  it('сообщение ровно на границе остаётся одним кадром', () => {
    expect(frame(bytes(100), 100)).toHaveLength(1)
  })

  it('сообщение на байт длиннее границы режется надвое', () => {
    expect(frame(bytes(101), 100)).toHaveLength(2)
  })

  it('длинное сообщение режется на нужное число кусков', () => {
    expect(frame(bytes(250), 100)).toHaveLength(3)
  })

  it('пустое сообщение даёт один кадр с одним заголовком', () => {
    const frames = frame(new Uint8Array(0))
    expect(frames).toHaveLength(1)
    expect(frames[0]).toHaveLength(FRAME_HEADER_SIZE)
  })

  it('все кадры одного сообщения имеют общий идентификатор', () => {
    const frames = frame(bytes(250), 100)
    const id = frames[0].slice(0, 16).toString()
    expect(frames.every((f) => f.slice(0, 16).toString() === id)).toBe(true)
  })

  it('разные сообщения получают разные идентификаторы', () => {
    const a = frame(bytes(10))[0].slice(0, 16).toString()
    const b = frame(bytes(10))[0].slice(0, 16).toString()
    expect(a).not.toBe(b)
  })

  it('отказывается резать сообщение на больше чем 65535 кусков', () => {
    expect(() => frame(bytes(70000), 1)).toThrow(/слишком большое/)
  })

  it('отказывается работать с неположительным размером куска', () => {
    expect(() => frame(bytes(10), 0)).toThrow()
  })
})

describe('Reassembler', () => {
  let r: Reassembler

  beforeEach(() => {
    r = new Reassembler()
  })

  it('возвращает односоставное сообщение сразу', () => {
    const payload = bytes(10, 3)
    expect(r.push(frame(payload)[0])).toEqual(payload)
  })

  it('не хранит состояние для односоставного сообщения', () => {
    r.push(frame(bytes(10))[0])
    expect(r.pendingCount).toBe(0)
  })

  it('собирает сообщение из нескольких кусков', () => {
    const payload = bytes(250, 5)
    const frames = frame(payload, 100)
    expect(r.push(frames[0])).toBeNull()
    expect(r.push(frames[1])).toBeNull()
    expect(r.push(frames[2])).toEqual(payload)
  })

  it('собирает сообщение при перемешанном порядке кусков', () => {
    const payload = bytes(250, 9)
    const [a, b, c] = frame(payload, 100)
    expect(r.push(c)).toBeNull()
    expect(r.push(a)).toBeNull()
    expect(r.push(b)).toEqual(payload)
  })

  it('игнорирует повторно пришедший кусок', () => {
    const payload = bytes(250, 4)
    const [a, b, c] = frame(payload, 100)
    r.push(a)
    r.push(a)
    r.push(b)
    expect(r.push(c)).toEqual(payload)
  })

  it('забывает сообщение после сборки', () => {
    const frames = frame(bytes(250), 100)
    frames.forEach((f) => r.push(f))
    expect(r.pendingCount).toBe(0)
  })

  it('собирает два сообщения, пришедшие вперемешку', () => {
    const first = bytes(250, 1)
    const second = bytes(250, 2)
    const f = frame(first, 100)
    const s = frame(second, 100)
    r.push(f[0])
    r.push(s[0])
    r.push(f[1])
    r.push(s[1])
    expect(r.push(s[2])).toEqual(second)
    expect(r.push(f[2])).toEqual(first)
  })

  it('отбрасывает кадр короче заголовка', () => {
    expect(r.push(new Uint8Array(5))).toBeNull()
  })

  it('отбрасывает кадр с номером куска больше их общего числа', () => {
    const f = frame(bytes(250), 100)[0]
    new DataView(f.buffer, f.byteOffset).setUint16(16, 9)
    expect(r.push(f)).toBeNull()
    expect(r.pendingCount).toBe(0)
  })

  it('отбрасывает кадр с нулевым числом кусков', () => {
    const f = frame(bytes(10))[0]
    new DataView(f.buffer, f.byteOffset).setUint16(18, 0)
    expect(r.push(f)).toBeNull()
  })

  it('выбрасывает недособранное сообщение по истечении срока', () => {
    let now = 0
    const timed = new Reassembler({ ttlMs: 1000, now: () => now })
    timed.push(frame(bytes(250), 100)[0])
    expect(timed.pendingCount).toBe(1)
    now = 1001
    timed.sweep()
    expect(timed.pendingCount).toBe(0)
  })

  it('не трогает свежие недособранные сообщения', () => {
    let now = 0
    const timed = new Reassembler({ ttlMs: 1000, now: () => now })
    timed.push(frame(bytes(250), 100)[0])
    now = 500
    timed.sweep()
    expect(timed.pendingCount).toBe(1)
  })

  it('копирует куски многочастного сообщения, не полагаясь на буфер кадра', () => {
    const payload = bytes(250, 42)
    const frames = frame(payload, 100)
    const result = r.push(frames[0])
    expect(result).toBeNull()
    frames[0].fill(0)
    r.push(frames[1])
    const assembled = r.push(frames[2])
    expect(assembled).toEqual(payload)
  })

  it('порог нарезки по умолчанию оставляет запас под лимит LiveKit', () => {
    expect(MAX_PAYLOAD + FRAME_HEADER_SIZE).toBeLessThan(15000)
  })
})
