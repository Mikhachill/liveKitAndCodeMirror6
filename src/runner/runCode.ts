import { transpile } from './transpile'
import type { Language, RunEvent } from './types'

/** Лимит времени на выполнение кода кандидата. */
export const RUN_TIMEOUT_MS = 5_000

/** Минимальный интерфейс воркера, достаточный для управления запуском. */
export interface WorkerLike {
  postMessage(message: unknown): void
  terminate(): void
  onmessage: ((event: { data: unknown }) => void) | null
  onerror: ((event: unknown) => void) | null
}

export interface RunOptions {
  timeoutMs?: number
  spawnWorker?: () => WorkerLike
}

export interface RunHandle {
  cancel(): void
}

const defaultSpawn = (): WorkerLike =>
  new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }) as WorkerLike

/**
 * Запускает код кандидата в воркере: транспилирует TypeScript в JS,
 * следит за таймаутом и позволяет отменить выполнение снаружи.
 * Гарантирует ровно одно событие done на весь запуск.
 */
export function runCode(
  code: string,
  language: Language,
  onEvent: (event: RunEvent) => void,
  options: RunOptions = {},
): RunHandle {
  let source: string
  try {
    source = transpile(code, language)
  } catch (error) {
    // Ошибка транспиляции обрабатывается до создания воркера — сам воркер
    // в этом случае не создаётся.
    onEvent({ type: 'error', message: error instanceof Error ? error.message : String(error) })
    onEvent({ type: 'done' })
    return { cancel: () => {} }
  }

  const worker = (options.spawnWorker ?? defaultSpawn)()
  let finished = false

  const stop = (final?: RunEvent): void => {
    if (finished) return
    finished = true
    clearTimeout(timer)
    worker.terminate()
    if (final) onEvent(final)
    onEvent({ type: 'done' })
  }

  const timer = setTimeout(() => stop({ type: 'timeout' }), options.timeoutMs ?? RUN_TIMEOUT_MS)

  worker.onmessage = ({ data }) => {
    if (finished) return
    const event = data as RunEvent
    if (event.type === 'done') stop()
    else onEvent(event)
  }

  worker.onerror = (error: unknown) => {
    stop({
      type: 'error',
      message: `Сбой при выполнении: ${error instanceof Error ? error.message : String(error)}`,
    })
  }

  worker.postMessage({ code: source })

  return {
    cancel: () => {
      if (finished) return
      finished = true
      clearTimeout(timer)
      worker.terminate()
    },
  }
}
