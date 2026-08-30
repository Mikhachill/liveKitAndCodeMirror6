import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchToken } from './fetchToken'

function stubFetch(response: { ok: boolean; status?: number; body: unknown }) {
  const spy = vi.fn(async (_input: RequestInfo | URL) => ({
    ok: response.ok,
    status: response.status ?? (response.ok ? 200 : 400),
    json: async () => response.body,
  }))
  vi.stubGlobal('fetch', spy)
  return spy
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('fetchToken', () => {
  it('возвращает токен из ответа', async () => {
    stubFetch({ ok: true, body: { token: 'jwt-строка' } })
    await expect(fetchToken('к', 'Михаил')).resolves.toBe('jwt-строка')
  })

  it('передаёт комнату и имя в параметрах запроса', async () => {
    const spy = stubFetch({ ok: true, body: { token: 'jwt' } })
    await fetchToken('interview 42', 'Иван Петров')
    const url = String(spy.mock.calls[0][0])
    expect(url).toContain('room=interview+42')
    expect(url).toContain(encodeURIComponent('Иван').replace(/%20/g, '+'))
  })

  it('передаёт наружу сообщение об ошибке сервера', async () => {
    stubFetch({ ok: false, status: 400, body: { error: 'Не указано поле «имя участника»' } })
    await expect(fetchToken('к', '')).rejects.toThrow('Не указано поле «имя участника»')
  })

  it('на ответ без объяснения даёт общее сообщение', async () => {
    stubFetch({ ok: false, status: 500, body: {} })
    await expect(fetchToken('к', 'Михаил')).rejects.toThrow(/Не удалось получить токен/)
  })

  it('на успешный ответ без токена сообщает об ошибке', async () => {
    stubFetch({ ok: true, body: {} })
    await expect(fetchToken('к', 'Михаил')).rejects.toThrow(/Не удалось получить токен/)
  })

  it('оборачивает сетевой сбой в понятную ошибку', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('нет сети') }))
    await expect(fetchToken('к', 'Михаил')).rejects.toThrow(/Сервер токенов недоступен/)
  })
})
