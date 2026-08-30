import { formatArgs } from './format'
import type { RunEvent } from './types'

type Level = 'log' | 'warn' | 'error'

/**
 * Выполняет код кандидата, подменяя console на время выполнения и
 * перехватывая вывод и ошибки. Всегда завершается ровно одним событием
 * done — в блоке finally, даже если код выбросил ошибку или вернул
 * отклонённый промис.
 */
export async function executeCode(
  code: string,
  post: (event: RunEvent) => void,
): Promise<void> {
  const original: Record<Level, (...args: unknown[]) => void> = {
    log: console.log,
    warn: console.warn,
    error: console.error,
  }
  const patch = (level: Level) => (...args: unknown[]) =>
    post({ type: 'log', level, text: formatArgs(args) })

  console.log = patch('log')
  console.warn = patch('warn')
  console.error = patch('error')

  try {
    // Оборачиваем в асинхронную функцию, чтобы работал await верхнего уровня.
    const factory = new Function(`return (async () => {\n${code}\n})()`)
    await (factory() as Promise<unknown>)
  } catch (error) {
    post({
      type: 'error',
      message: error instanceof Error ? `${error.name}: ${error.message}` : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })
  } finally {
    console.log = original.log
    console.warn = original.warn
    console.error = original.error
    post({ type: 'done' })
  }
}
