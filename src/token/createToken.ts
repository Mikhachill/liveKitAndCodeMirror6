import { AccessToken } from 'livekit-server-sdk'
import type { TokenParams } from './validate.ts'

export type Role = 'interviewer' | 'candidate'

export interface LiveKitCredentials {
  apiKey: string
  apiSecret: string
}

const TOKEN_TTL = '4h'

/**
 * LiveKit разрывает предыдущее соединение при совпадении identity, поэтому к
 * имени добавляется случайный суффикс: два Михаила в одной комнате не выбивают
 * друг друга.
 */
export function makeIdentity(name: string): string {
  const suffix = crypto.getRandomValues(new Uint8Array(3))
  const hex = [...suffix].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${name}#${hex}`
}

export async function createToken(
  params: TokenParams & { role?: Role },
  credentials: LiveKitCredentials,
): Promise<string> {
  const token = new AccessToken(credentials.apiKey, credentials.apiSecret, {
    identity: makeIdentity(params.name),
    name: params.name,
    metadata: JSON.stringify({ role: params.role ?? 'interviewer' }),
    ttl: TOKEN_TTL,
  })
  token.addGrant({
    roomJoin: true,
    room: params.room,
    canPublish: true,
    canSubscribe: true,
    // Без этого права не поедет синхронизация текста.
    canPublishData: true,
  })
  return token.toJwt()
}
