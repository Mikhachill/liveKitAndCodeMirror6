import { describe, expect, it, vi } from 'vitest'

vi.mock('./handleTokenRequest.ts', () => ({
  handleTokenRequest: vi.fn(),
}))

import { handleTokenRequest } from './handleTokenRequest.ts'
import { tokenPlugin } from './vitePlugin.ts'

type Handler = (req: { url?: string }, res: FakeResponse) => void

class FakeResponse {
  statusCode = 0
  headers: Record<string, string> = {}
  ended = false
  body = ''

  setHeader(name: string, value: string): void {
    this.headers[name] = value
  }

  end(chunk?: string): void {
    this.ended = true
    if (chunk !== undefined) this.body = chunk
  }
}

function getHandler(credentials: { apiKey?: string; apiSecret?: string } = {}): Handler {
  let captured: Handler | undefined
  const fakeServer = {
    middlewares: {
      use: (_path: string, handler: Handler) => {
        captured = handler
      },
    },
  }
  const configureServer = tokenPlugin(credentials).configureServer as
    | ((server: typeof fakeServer) => void)
    | undefined
  configureServer?.(fakeServer)
  if (!captured) throw new Error('middleware не зарегистрирован')
  return captured
}

describe('tokenPlugin', () => {
  it('при отклонённом промисе отвечает 500 и завершает ответ', async () => {
    vi.mocked(handleTokenRequest).mockRejectedValue(new Error('сеть легла'))
    const handler = getHandler()
    const res = new FakeResponse()

    handler({ url: '/api/token?room=к&name=Михаил' }, res)
    // handleTokenRequest вызывается асинхронно — ждём микротаски.
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(res.ended).toBe(true)
    expect(res.statusCode).toBe(500)
    expect(JSON.parse(res.body)).toHaveProperty('error')
  })

  it('на успешный ответ выставляет статус и тело', async () => {
    vi.mocked(handleTokenRequest).mockResolvedValue({ status: 200, body: { token: 'jwt' } })
    const handler = getHandler()
    const res = new FakeResponse()

    handler({ url: '/api/token?room=к&name=Михаил' }, res)
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(res.ended).toBe(true)
    expect(res.statusCode).toBe(200)
    expect(JSON.parse(res.body)).toEqual({ token: 'jwt' })
  })
})
