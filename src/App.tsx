import { useState } from 'react'
import { LiveKitRoom } from '@livekit/components-react'
import { fetchToken } from './livekit/fetchToken'
import { JoinScreen } from './ui/JoinScreen'
import { Workspace } from './ui/Workspace'

interface Session {
  room: string
  token: string
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const join = (room: string, name: string): void => {
    if (!import.meta.env.VITE_LIVEKIT_URL) {
      setError(
        'Не задан адрес сервера LiveKit (переменная окружения VITE_LIVEKIT_URL). Обратитесь к администратору.',
      )
      return
    }
    setBusy(true)
    setError(null)
    fetchToken(room, name)
      .then((token) => setSession({ room, token }))
      .catch((cause: unknown) =>
        setError(cause instanceof Error ? cause.message : String(cause)),
      )
      .finally(() => setBusy(false))
  }

  // Соединение может отвалиться на уровне LiveKit ещё до входа в комнату:
  // сервер недоступен или токен отвергнут. Возвращаем на экран входа с
  // понятным сообщением вместо пустого рабочего экрана.
  const onConnectionError = (cause: Error): void => {
    setSession(null)
    setError(`Не удалось подключиться к комнате: ${cause.message}`)
  }

  if (session === null) {
    return <JoinScreen onJoin={join} error={error} busy={busy} />
  }

  return (
    <LiveKitRoom
      token={session.token}
      serverUrl={import.meta.env.VITE_LIVEKIT_URL}
      connect
      audio
      video
      data-lk-theme="default"
      className="room"
      onError={onConnectionError}
    >
      <Workspace room={session.room} />
    </LiveKitRoom>
  )
}
