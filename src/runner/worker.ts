import { executeCode } from './execute'
import type { RunEvent } from './types'

// Тонкая точка входа воркера: вся логика — в executeCode, поэтому
// этот файл не тестируется напрямую.
self.onmessage = (event: MessageEvent<{ code: string }>) => {
  void executeCode(event.data.code, (runEvent: RunEvent) => self.postMessage(runEvent))
}
