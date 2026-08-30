import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { Awareness } from 'y-protocols/awareness'
import { FakeNetwork, type FakeTransport } from '../testing/fakeTransport'
import { AWARENESS_TOPIC, DOC_TOPIC, LiveKitYjsProvider } from './provider'

interface Peer {
  doc: Y.Doc
  awareness: Awareness
  transport: FakeTransport
  provider: LiveKitYjsProvider
}

function makePeer(net: FakeNetwork, id: string): Peer {
  const doc = new Y.Doc()
  const awareness = new Awareness(doc)
  const transport = net.join(id)
  const provider = new LiveKitYjsProvider(doc, awareness, transport)
  return { doc, awareness, transport, provider }
}

const text = (peer: Peer) => peer.doc.getText('code').toString()

describe('LiveKitYjsProvider', () => {
  let net: FakeNetwork
  const peers: Peer[] = []

  beforeEach(() => {
    vi.useFakeTimers()
    net = new FakeNetwork()
    peers.length = 0
  })

  afterEach(() => {
    peers.forEach((p) => p.provider.destroy())
    vi.useRealTimers()
  })

  function connectedPeer(id: string): Peer {
    const peer = makePeer(net, id)
    peer.provider.connect()
    peers.push(peer)
    return peer
  }

  it('правка одного участника появляется у другого', () => {
    const a = connectedPeer('a')
    const b = connectedPeer('b')
    a.doc.getText('code').insert(0, 'const x = 1')
    expect(text(b)).toBe('const x = 1')
  })

  it('правки в обе стороны сходятся к одному тексту', () => {
    const a = connectedPeer('a')
    const b = connectedPeer('b')
    a.doc.getText('code').insert(0, 'aaa')
    b.doc.getText('code').insert(0, 'bbb')
    expect(text(a)).toBe(text(b))
  })

  it('подключившийся позже получает уже написанный текст', () => {
    const a = connectedPeer('a')
    a.doc.getText('code').insert(0, 'написано до входа')
    const b = connectedPeer('b')
    expect(text(b)).toBe('написано до входа')
  })

  it('документ больше порога нарезки доезжает целиком', () => {
    const a = connectedPeer('a')
    const big = 'x'.repeat(50_000)
    a.doc.getText('code').insert(0, big)
    const b = connectedPeer('b')
    expect(text(b)).toHaveLength(50_000)
  })

  it('три участника сходятся к одному тексту', () => {
    const a = connectedPeer('a')
    const b = connectedPeer('b')
    const c = connectedPeer('c')
    a.doc.getText('code').insert(0, '1')
    b.doc.getText('code').insert(0, '2')
    c.doc.getText('code').insert(0, '3')
    expect(text(a)).toBe(text(b))
    expect(text(b)).toBe(text(c))
  })

  it('правки документа уходят надёжной доставкой в тему y-doc', () => {
    const a = connectedPeer('a')
    connectedPeer('b')
    a.transport.sent.length = 0
    a.doc.getText('code').insert(0, 'q')
    expect(a.transport.sent[0]).toMatchObject({ topic: DOC_TOPIC, reliable: true })
  })

  it('состояние awareness доезжает до другого участника', () => {
    const a = connectedPeer('a')
    const b = connectedPeer('b')
    a.awareness.setLocalStateField('user', { name: 'Михаил' })
    vi.advanceTimersByTime(50)
    expect(b.awareness.getStates().get(a.doc.clientID)).toEqual({ user: { name: 'Михаил' } })
  })

  it('awareness уходит ненадёжной доставкой в свою тему', () => {
    const a = connectedPeer('a')
    connectedPeer('b')
    a.transport.sent.length = 0
    a.awareness.setLocalStateField('user', { name: 'Михаил' })
    vi.advanceTimersByTime(50)
    expect(a.transport.sent[0]).toMatchObject({ topic: AWARENESS_TOPIC, reliable: false })
  })

  it('несколько изменений awareness подряд склеиваются в одну отправку', () => {
    const a = connectedPeer('a')
    connectedPeer('b')
    a.transport.sent.length = 0
    for (let i = 0; i < 5; i++) a.awareness.setLocalStateField('cursor', { pos: i })
    vi.advanceTimersByTime(50)
    expect(a.transport.sent.filter((s) => s.topic === AWARENESS_TOPIC)).toHaveLength(1)
  })

  it('до истечения окна троттлинга awareness не отправляется', () => {
    const a = connectedPeer('a')
    connectedPeer('b')
    a.transport.sent.length = 0
    a.awareness.setLocalStateField('cursor', { pos: 1 })
    vi.advanceTimersByTime(20)
    expect(a.transport.sent).toHaveLength(0)
  })

  it('принятая правка не рассылается обратно', () => {
    const a = connectedPeer('a')
    const b = connectedPeer('b')
    b.transport.sent.length = 0
    a.doc.getText('code').insert(0, 'эхо?')
    expect(b.transport.sent).toHaveLength(0)
  })

  it('ответ на запрос состояния уходит адресно, а не всем', () => {
    const a = connectedPeer('a')
    a.doc.getText('code').insert(0, 'текст')
    a.transport.sent.length = 0
    connectedPeer('b')
    expect(a.transport.sent.every((s) => s.to === 'b')).toBe(true)
  })

  it('новому участнику отправляется запрос состояния', () => {
    const a = connectedPeer('a')
    a.transport.sent.length = 0
    a.transport.peerJoined('z')
    expect(a.transport.sent).toHaveLength(1)
    expect(a.transport.sent[0].to).toBe('z')
  })

  it('после destroy правки больше не отправляются', () => {
    const a = connectedPeer('a')
    connectedPeer('b')
    a.provider.destroy()
    a.transport.sent.length = 0
    a.doc.getText('code').insert(0, 'после смерти')
    expect(a.transport.sent).toHaveLength(0)
  })

  it('после destroy входящие сообщения не применяются', () => {
    const a = connectedPeer('a')
    const b = connectedPeer('b')
    b.provider.destroy()
    a.doc.getText('code').insert(0, 'молчание')
    expect(text(b)).toBe('')
  })

  it('битый кадр не роняет провайдер и не портит документ', () => {
    const a = connectedPeer('a')
    a.doc.getText('code').insert(0, 'цело')
    const b = net.join('b')
    expect(() => b.send(DOC_TOPIC, new Uint8Array([1, 2, 3, 4, 5]))).not.toThrow()
    expect(text(a)).toBe('цело')
  })

  it('сообщения из чужой темы игнорируются', () => {
    const a = connectedPeer('a')
    const outsider = net.join('outsider')
    outsider.send('другая-тема', new Uint8Array([0, 0]))
    expect(text(a)).toBe('')
  })
})
