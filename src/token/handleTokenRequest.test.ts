import { describe, expect, it } from 'vitest'
import { handleTokenRequest } from './handleTokenRequest'

const credentials = { apiKey: 'ключ', apiSecret: 'секрет-достаточной-длины-1234567890' }
const query = (search: string) => new URLSearchParams(search)

describe('handleTokenRequest', () => {
  it('на корректный запрос отдаёт токен', async () => {
    const response = await handleTokenRequest(query('room=к&name=Михаил'), credentials)
    expect(response.status).toBe(200)
    expect(typeof response.body.token).toBe('string')
  })

  it('на пустые параметры отвечает 400', async () => {
    const response = await handleTokenRequest(query(''), credentials)
    expect(response.status).toBe(400)
  })

  it('в ответе с ошибкой объясняет причину', async () => {
    const response = await handleTokenRequest(query('room=&name=Михаил'), credentials)
    expect(response.body.error).toContain('комнат')
  })

  it('без ключей сервера отвечает 500', async () => {
    const response = await handleTokenRequest(query('room=к&name=Михаил'), {})
    expect(response.status).toBe(500)
  })

  it('сообщение о ненастроенном сервере называет переменные окружения', async () => {
    const response = await handleTokenRequest(query('room=к&name=Михаил'), {})
    expect(String(response.body.error)).toContain('LIVEKIT_API_KEY')
  })

  it('проверяет параметры до обращения к ключам', async () => {
    const response = await handleTokenRequest(query('room=&name='), {})
    expect(response.status).toBe(400)
  })

  it('не возвращает секрет в ответе', async () => {
    const response = await handleTokenRequest(query('room=к&name=Михаил'), credentials)
    expect(JSON.stringify(response.body)).not.toContain(credentials.apiSecret)
  })
})
