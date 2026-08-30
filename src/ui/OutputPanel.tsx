import type { RunEvent } from '../runner/types'
import { RUN_TIMEOUT_MS } from '../runner/runCode'

export interface OutputPanelProps {
  events: RunEvent[]
  running: boolean
}

export function OutputPanel({ events, running }: OutputPanelProps) {
  return (
    <section className="output">
      <h2>Вывод</h2>
      {events.length === 0 && !running ? (
        <p className="hint">Запустите код, чтобы увидеть вывод</p>
      ) : null}
      <ul>
        {events.map((event, index) => (
          <li key={index}>{renderEvent(event)}</li>
        ))}
      </ul>
      {running ? <p className="hint">Выполняется…</p> : null}
    </section>
  )
}

function renderEvent(event: RunEvent) {
  if (event.type === 'log') {
    return <span className={`level-${event.level}`}>{event.text}</span>
  }
  if (event.type === 'error') {
    return (
      <span className="level-error">
        {event.message}
        {event.stack ? <pre>{event.stack}</pre> : null}
      </span>
    )
  }
  if (event.type === 'timeout') {
    return (
      <span className="level-error">
        Превышен лимит времени ({RUN_TIMEOUT_MS / 1000} с). Выполнение остановлено.
      </span>
    )
  }
  return null
}
