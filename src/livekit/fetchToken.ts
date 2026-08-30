export async function fetchToken(room: string, name: string): Promise<string> {
  const query = new URLSearchParams({ room, name })

  let response: Response
  try {
    response = await fetch(`/api/token?${query}`)
  } catch (error) {
    throw new Error(
      `Сервер токенов недоступен: ${error instanceof Error ? error.message : String(error)}`,
    )
  }

  const body = (await response.json().catch(() => ({}))) as { token?: string; error?: string }
  if (!response.ok || typeof body.token !== 'string') {
    throw new Error(body.error ?? 'Не удалось получить токен')
  }
  return body.token
}
