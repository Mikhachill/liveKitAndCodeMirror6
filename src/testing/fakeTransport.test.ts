import { describe, expect, it } from 'vitest'
import type { TransportMessage } from '../sync/transport'
import { FakeNetwork } from './fakeTransport'

const payload = new Uint8Array([1, 2, 3])

describe('поддельная сеть', () => {
  it('доставляет широковещательное сообщение другому участнику', () => {
    const net = new FakeNetwork()
    const a = net.join('a')
    const b = net.join('b')
    const received: TransportMessage[] = []
    b.onMessage((m) => received.push(m))

    a.send('y-doc', payload)
    expect(received).toEqual([{ topic: 'y-doc', payload, from: 'a' }])
  })

  it('не доставляет сообщение отправителю', () => {
    const net = new FakeNetwork()
    const a = net.join('a')
    net.join('b')
    const received: TransportMessage[] = []
    a.onMessage((m) => received.push(m))

    a.send('y-doc', payload)
    expect(received).toHaveLength(0)
  })

  it('адресное сообщение получает только адресат', () => {
    const net = new FakeNetwork()
    const a = net.join('a')
    const b = net.join('b')
    const c = net.join('c')
    const toB: TransportMessage[] = []
    const toC: TransportMessage[] = []
    b.onMessage((m) => toB.push(m))
    c.onMessage((m) => toC.push(m))

    a.send('y-doc', payload, { to: 'b' })
    expect(toB).toHaveLength(1)
    expect(toC).toHaveLength(0)
  })

  it('записывает отправленное для проверок', () => {
    const net = new FakeNetwork()
    const a = net.join('a')
    a.send('y-awareness', payload, { reliable: false })
    expect(a.sent).toEqual([
      { topic: 'y-awareness', payload, reliable: false, to: undefined },
    ])
  })

  it('по умолчанию отправка считается надёжной', () => {
    const net = new FakeNetwork()
    const a = net.join('a')
    a.send('y-doc', payload)
    expect(a.sent[0].reliable).toBe(true)
  })

  it('сообщает уже подключённым о новом участнике', () => {
    const net = new FakeNetwork()
    const a = net.join('a')
    const joined: string[] = []
    a.onPeerJoin((id) => joined.push(id))

    net.join('b')
    expect(joined).toEqual(['b'])
  })

  it('не сообщает новому участнику о нём самом', () => {
    const net = new FakeNetwork()
    net.join('a')
    const b = net.join('b')
    const joined: string[] = []
    b.onPeerJoin((id) => joined.push(id))
    expect(joined).toHaveLength(0)
  })

  it('отписка прекращает доставку', () => {
    const net = new FakeNetwork()
    const a = net.join('a')
    const b = net.join('b')
    const received: TransportMessage[] = []
    const off = b.onMessage((m) => received.push(m))

    off()
    a.send('y-doc', payload)
    expect(received).toHaveLength(0)
  })
})
