import type { Plugin } from 'vite'
import type { LiveKitCredentials } from './createToken.ts'
import { handleTokenRequest } from './handleTokenRequest.ts'

export function tokenPlugin(credentials: Partial<LiveKitCredentials>): Plugin {
  return {
    name: 'interview-token',
    configureServer(server) {
      server.middlewares.use('/api/token', (req, res) => {
        const url = new URL(req.url ?? '/', 'http://localhost')
        handleTokenRequest(url.searchParams, credentials)
          .then(({ status, body }) => {
            res.statusCode = status
            res.setHeader('content-type', 'application/json; charset=utf-8')
            res.end(JSON.stringify(body))
          })
          .catch((error: unknown) => {
            console.error('не удалось обработать запрос токена', error)
            res.statusCode = 500
            res.setHeader('content-type', 'application/json; charset=utf-8')
            res.end(JSON.stringify({ error: 'Внутренняя ошибка сервера токенов' }))
          })
      })
    },
  }
}
