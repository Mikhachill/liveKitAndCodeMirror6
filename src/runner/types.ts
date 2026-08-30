export type Language = 'javascript' | 'typescript'

export type RunEvent =
  | { type: 'log'; level: 'log' | 'warn' | 'error'; text: string }
  | { type: 'error'; message: string; stack?: string }
  | { type: 'timeout' }
  | { type: 'done' }
