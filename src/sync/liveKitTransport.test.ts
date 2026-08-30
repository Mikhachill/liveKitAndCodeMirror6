import { describe, expect, it, vi } from 'vitest'
import type { TransportMessage } from './transport'
import { LiveKitTransport, type RoomLike } from './liveKitTransport'

interface PublishCall {
  payload: Uint8Array
  options: { reliable?: boolean; topic?: string; destinationIdentities?: string[] }
}

function makeRoom(identity = 'я') {
  const handlers = new Map<string, Array<(...args: unknown[]) => void>>()
  const published: PublishCall[] = []
  const room: RoomLike = {
    localParticipant: {
      identity,
      publishData: (payload, options) => {
        published.push({ payload, options })
        return Promise.resolve()
      },
    },
    on: (event, cb) => {
      const list = handlers.get(event) ?? []
      list.push(cb)
      handlers.set(event, list)
    },
    off: (event, cb) => {
      handlers.set(event, (handlers.get(event) ?? []).filter((h) => h !== cb))
    },
  }
  const emit = (event: string, ...args: unknown[]) => {
    for (const cb of handlers.get(event) ?? []) cb(...args)
  }
  return { room, published, emit, handlers }
}

const payload = new Uint8Array([4, 2])

describe('LiveKitTransport', () => {
  it('отдаёт идентификатор локального участника', () => {
    const { room } = makeRoom('михаил#ab12')
    expect(new LiveKitTransport(room).selfId).toBe('михаил#ab12')
  })

  it('отправляет данные с указанной темой', () => {
    const { room, published } = makeRoom()
    new LiveKitTransport(room).send('y-doc', payload)
    expect(published[0].options.topic).toBe('y-doc')
    expect(published[0].payload).toBe(payload)
  })

  it('по умолчанию отправляет надёжно', () => {
    const { room, published } = makeRoom()
    new LiveKitTransport(room).send('y-doc', payload)
    expect(published[0].options.reliable).toBe(true)
  })

  it('передаёт признак ненадёжной доставки', () => {
    const { room, published } = makeRoom()
    new LiveKitTransport(room).send('y-awareness', payload, { reliable: false })
    expect(published[0].options.reliable).toBe(false)
  })

  it('адресное сообщение уходит одному получателю', () => {
    const { room, published } = makeRoom()
    new LiveKitTransport(room).send('y-doc', payload, { to: 'кандидат#77' })
    expect(published[0].options.destinationIdentities).toEqual(['кандидат#77'])
  })

  it('широковещательное сообщение не указывает получателей', () => {
    const { room, published } = makeRoom()
    new LiveKitTransport(room).send('y-doc', payload)
    expect(published[0].options.destinationIdentities).toBeUndefined()
  })

  it('пробрасывает входящие данные с темой и отправителем', () => {
    const { room, emit } = makeRoom()
    const received: TransportMessage[] = []
    new LiveKitTransport(room).onMessage((m) => received.push(m))

    emit('dataReceived', payload, { identity: 'кандидат#77' }, undefined, 'y-doc')
    expect(received).toEqual([{ topic: 'y-doc', payload, from: 'кандидат#77' }])
  })

  it('данные без темы получают пустую тему и не роняют обработчик', () => {
    const { room, emit } = makeRoom()
    const received: TransportMessage[] = []
    new LiveKitTransport(room).onMessage((m) => received.push(m))

    emit('dataReceived', payload, undefined, undefined, undefined)
    expect(received).toEqual([{ topic: '', payload, from: '' }])
  })

  it('сообщает о подключении участника', () => {
    const { room, emit } = makeRoom()
    const joined: string[] = []
    new LiveKitTransport(room).onPeerJoin((id) => joined.push(id))

    emit('participantConnected', { identity: 'кандидат#77' })
    expect(joined).toEqual(['кандидат#77'])
  })

  it('отписка снимает обработчик с комнаты', () => {
    const { room, emit, handlers } = makeRoom()
    const received: TransportMessage[] = []
    const off = new LiveKitTransport(room).onMessage((m) => received.push(m))

    off()
    emit('dataReceived', payload, { identity: 'кто-то' }, undefined, 'y-doc')
    expect(received).toHaveLength(0)
    expect(handlers.get('dataReceived')).toHaveLength(0)
  })

  it('отказ публикации не выбрасывает исключение наружу', async () => {
    const { room } = makeRoom()
    room.localParticipant.publishData = () => Promise.reject(new Error('нет связи'))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    expect(() => new LiveKitTransport(room).send('y-doc', payload)).not.toThrow()
    await Promise.resolve()
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })
})
