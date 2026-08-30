import { useState } from 'react'
import { LiveKitRoom } from '@livekit/components-react'
import { MediaDeviceFailure } from 'livekit-client'
import { fetchToken } from './livekit/fetchToken'
import { JoinScreen } from './ui/JoinScreen'
import { Workspace } from './ui/Workspace'

interface Session {
  room: string
  token: string
}

/**
 * Причины, которые MediaDeviceFailure.getFailure() распознаёт по имени
 * ошибки (NotAllowedError, NotFoundError, NotReadableError и их синонимы).
 * Специально не включает MediaDeviceFailure.Other — getFailure() отдаёт
 * его для любой ошибки с непустым полем name, то есть практически для
 * любого Error, включая настоящие сбои подключения. Полагаться на Other
 * означало бы прятать реальные сбои подключения как «проблему с медиа».
 */
const KNOWN_MEDIA_DEVICE_FAILURES = new Set<MediaDeviceFailure>([
  MediaDeviceFailure.PermissionDenied,
  MediaDeviceFailure.NotFound,
  MediaDeviceFailure.DeviceInUse,
])

/**
 * LiveKitRoom вызывает onError не только при сбое самого подключения, но и
 * когда после успешного входа не удаётся включить камеру/микрофон
 * (например, пользователь нажал «Запретить», либо камера занята другим
 * приложением) — оба случая проходят через один и тот же коллбэк. Спека
 * §8 требует: без доступа к камере/микрофону вход в комнату всё равно
 * происходит, медиа просто отключено. Поэтому такие ошибки не должны
 * рвать сессию.
 */
function isMediaDeviceError(cause: Error): boolean {
  const failure = MediaDeviceFailure.getFailure(cause)
  return failure !== undefined && KNOWN_MEDIA_DEVICE_FAILURES.has(failure)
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
  // понятным сообщением вместо пустого рабочего экрана. Отказ в доступе к
  // камере/микрофону сессию не рвёт — см. isMediaDeviceError.
  const onConnectionError = (cause: Error): void => {
    if (isMediaDeviceError(cause)) {
      console.warn('нет доступа к камере или микрофону', cause)
      return
    }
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
