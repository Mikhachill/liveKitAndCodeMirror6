import { createToken, type LiveKitCredentials } from './createToken.ts'
import { validateTokenParams } from './validate.ts'

export interface TokenResponse {
  status: number
  body: Record<string, unknown>
}

export async function handleTokenRequest(
  query: URLSearchParams,
  credentials: Partial<LiveKitCredentials>,
): Promise<TokenResponse> {
  const params = validateTokenParams({
    room: query.get('room'),
    name: query.get('name'),
  })
  if (!params.ok) return { status: 400, body: { error: params.error } }

  const { apiKey, apiSecret } = credentials
  if (!apiKey || !apiSecret) {
    return {
      status: 500,
      body: { error: 'Сервер не настроен: задайте LIVEKIT_API_KEY и LIVEKIT_API_SECRET в .env' },
    }
  }

  try {
    return { status: 200, body: { token: await createToken(params.value, { apiKey, apiSecret }) } }
  } catch (error) {
    console.error('не удалось выпустить токен', error)
    return { status: 500, body: { error: 'Не удалось выпустить токен' } }
  }
}
