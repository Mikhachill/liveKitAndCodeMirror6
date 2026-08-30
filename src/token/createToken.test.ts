import { describe, expect, it } from 'vitest'
import { createToken, makeIdentity } from './createToken'

const credentials = { apiKey: 'ключ', apiSecret: 'секрет-достаточной-длины-1234567890' }

function payloadOf(jwt: string): Record<string, any> {
  return JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString('utf8'))
}

describe('makeIdentity', () => {
  it('начинается с имени участника', () => {
    expect(makeIdentity('Михаил').startsWith('Михаил#')).toBe(true)
  })

  it('различается при одинаковых именах', () => {
    expect(makeIdentity('Михаил')).not.toBe(makeIdentity('Михаил'))
  })
})

describe('createToken', () => {
  it('выдаёт трёхчастный JWT', async () => {
    const token = await createToken({ room: 'interview-42', name: 'Михаил' }, credentials)
    expect(token.split('.')).toHaveLength(3)
  })

  it('разрешает вход именно в запрошенную комнату', async () => {
    const payload = payloadOf(await createToken({ room: 'interview-42', name: 'Михаил' }, credentials))
    expect(payload.video.room).toBe('interview-42')
    expect(payload.video.roomJoin).toBe(true)
  })

  it('разрешает публикацию медиа', async () => {
    const payload = payloadOf(await createToken({ room: 'к', name: 'Михаил' }, credentials))
    expect(payload.video.canPublish).toBe(true)
    expect(payload.video.canSubscribe).toBe(true)
  })

  it('разрешает отправку данных: без этого не работает синхронизация', async () => {
    const payload = payloadOf(await createToken({ room: 'к', name: 'Михаил' }, credentials))
    expect(payload.video.canPublishData).toBe(true)
  })

  it('по умолчанию выдаёт роль собеседующего', async () => {
    const payload = payloadOf(await createToken({ room: 'к', name: 'Михаил' }, credentials))
    expect(JSON.parse(payload.metadata)).toEqual({ role: 'interviewer' })
  })

  it('уважает переданную роль', async () => {
    const payload = payloadOf(
      await createToken({ room: 'к', name: 'Аня', role: 'candidate' }, credentials),
    )
    expect(JSON.parse(payload.metadata)).toEqual({ role: 'candidate' })
  })

  it('кладёт отображаемое имя отдельно от идентификатора', async () => {
    const payload = payloadOf(await createToken({ room: 'к', name: 'Михаил' }, credentials))
    expect(payload.name).toBe('Михаил')
    expect(payload.sub).not.toBe('Михаил')
    expect(payload.sub.startsWith('Михаил#')).toBe(true)
  })

  it('два участника с одинаковым именем получают разные идентификаторы', async () => {
    const first = payloadOf(await createToken({ room: 'к', name: 'Михаил' }, credentials))
    const second = payloadOf(await createToken({ room: 'к', name: 'Михаил' }, credentials))
    expect(first.sub).not.toBe(second.sub)
  })

  it('токен ограничен по времени', async () => {
    const payload = payloadOf(await createToken({ room: 'к', name: 'Михаил' }, credentials))
    expect(payload.exp).toBeGreaterThan(Math.floor(Date.now() / 1000))
  })
})
