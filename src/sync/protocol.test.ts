import { describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { Awareness } from 'y-protocols/awareness'
import {
  applyMessage,
  encodeAwareness,
  encodeSyncStep1,
  encodeUpdate,
} from './protocol'

function makePeer() {
  const doc = new Y.Doc()
  return { doc, awareness: new Awareness(doc) }
}

describe('протокол синхронизации', () => {
  it('опоздавший получает уже написанный текст', () => {
    const a = makePeer()
    const b = makePeer()
    a.doc.getText('code').insert(0, 'привет')

    const step1 = encodeSyncStep1(b.doc)
    const reply = applyMessage(step1, a.doc, a.awareness, 'сеть')
    expect(reply).not.toBeNull()

    applyMessage(reply as Uint8Array, b.doc, b.awareness, 'сеть')
    expect(b.doc.getText('code').toString()).toBe('привет')
  })

  it('обмен пустыми документами не ломается', () => {
    const a = makePeer()
    const b = makePeer()
    const reply = applyMessage(encodeSyncStep1(b.doc), a.doc, a.awareness, 'сеть')
    if (reply) applyMessage(reply, b.doc, b.awareness, 'сеть')
    expect(b.doc.getText('code').toString()).toBe('')
  })

  it('дельта применяется на другой стороне', () => {
    const a = makePeer()
    const b = makePeer()
    let captured: Uint8Array | null = null
    a.doc.on('update', (update: Uint8Array) => {
      captured = update
    })
    a.doc.getText('code').insert(0, 'const x = 1')

    applyMessage(encodeUpdate(captured as unknown as Uint8Array), b.doc, b.awareness, 'сеть')
    expect(b.doc.getText('code').toString()).toBe('const x = 1')
  })

  it('применение дельты не требует ответа', () => {
    const a = makePeer()
    const b = makePeer()
    let captured: Uint8Array | null = null
    a.doc.on('update', (u: Uint8Array) => {
      captured = u
    })
    a.doc.getText('code').insert(0, 'x')
    expect(applyMessage(encodeUpdate(captured as unknown as Uint8Array), b.doc, b.awareness, 'сеть')).toBeNull()
  })

  it('повторное применение той же дельты ничего не меняет', () => {
    const a = makePeer()
    const b = makePeer()
    let captured: Uint8Array | null = null
    a.doc.on('update', (u: Uint8Array) => {
      captured = u
    })
    a.doc.getText('code').insert(0, 'abc')
    const message = encodeUpdate(captured as unknown as Uint8Array)
    applyMessage(message, b.doc, b.awareness, 'сеть')
    applyMessage(message, b.doc, b.awareness, 'сеть')
    expect(b.doc.getText('code').toString()).toBe('abc')
  })

  it('применённая дельта помечается указанным источником', () => {
    const a = makePeer()
    const b = makePeer()
    let captured: Uint8Array | null = null
    a.doc.on('update', (u: Uint8Array) => {
      captured = u
    })
    a.doc.getText('code').insert(0, 'y')

    const origins: unknown[] = []
    b.doc.on('update', (_u: Uint8Array, origin: unknown) => origins.push(origin))
    applyMessage(encodeUpdate(captured as unknown as Uint8Array), b.doc, b.awareness, 'сеть')
    expect(origins).toEqual(['сеть'])
  })

  it('состояние awareness доезжает до другой стороны', () => {
    const a = makePeer()
    const b = makePeer()
    a.awareness.setLocalStateField('user', { name: 'Михаил' })

    const message = encodeAwareness(a.awareness, [a.doc.clientID])
    applyMessage(message, b.doc, b.awareness, 'сеть')

    expect(b.awareness.getStates().get(a.doc.clientID)).toEqual({ user: { name: 'Михаил' } })
  })

  it('неизвестный тип сообщения игнорируется', () => {
    const a = makePeer()
    expect(applyMessage(new Uint8Array([99]), a.doc, a.awareness, 'сеть')).toBeNull()
  })

  it('мусорные байты не роняют разбор и не портят документ', () => {
    const a = makePeer()
    a.doc.getText('code').insert(0, 'цел')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(applyMessage(new Uint8Array([0, 255, 255, 255, 7]), a.doc, a.awareness, 'сеть')).toBeNull()
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
    expect(a.doc.getText('code').toString()).toBe('цел')
  })

  it('пустое сообщение игнорируется', () => {
    const a = makePeer()
    expect(applyMessage(new Uint8Array(0), a.doc, a.awareness, 'сеть')).toBeNull()
  })
})
