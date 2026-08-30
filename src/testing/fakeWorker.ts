import type { WorkerLike } from '../runner/runCode'
import type { RunEvent } from '../runner/types'

/** Поддельный воркер для тестов: не создаёт настоящий поток, а лишь
 * запоминает отправленные сообщения и позволяет тесту сымитировать
 * ответ воркера. */
export class FakeWorker implements WorkerLike {
  readonly posted: unknown[] = []
  terminated = false
  onmessage: ((event: { data: unknown }) => void) | null = null
  onerror: ((event: unknown) => void) | null = null

  postMessage(message: unknown): void {
    this.posted.push(message)
  }

  terminate(): void {
    this.terminated = true
  }

  /** Имитирует сообщение из воркера. */
  emit(event: RunEvent): void {
    this.onmessage?.({ data: event })
  }

  /** Имитирует сбой самого воркера. */
  fail(error: unknown): void {
    this.onerror?.(error)
  }
}
