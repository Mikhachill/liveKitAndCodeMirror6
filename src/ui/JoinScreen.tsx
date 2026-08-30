import { useState, type FormEvent } from 'react'

export interface JoinScreenProps {
  onJoin: (room: string, name: string) => void
  error?: string | null
  busy?: boolean
}

export function JoinScreen({ onJoin, error, busy = false }: JoinScreenProps) {
  const [room, setRoom] = useState('')
  const [name, setName] = useState('')

  const ready = room.trim().length > 0 && name.trim().length > 0 && !busy

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!ready) return
    onJoin(room.trim(), name.trim())
  }

  return (
    <form className="join" onSubmit={submit}>
      <h1>Собеседование</h1>
      <label>
        Комната
        <input value={room} onChange={(e) => setRoom(e.target.value)} autoFocus />
      </label>
      <label>
        Ваше имя
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      {error ? <p role="alert" className="error">{error}</p> : null}
      <button type="submit" disabled={!ready}>
        {busy ? 'Подключение…' : 'Войти'}
      </button>
    </form>
  )
}
