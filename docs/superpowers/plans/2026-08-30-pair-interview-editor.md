# План реализации: инструмент для технических собеседований

> **Для агентов-исполнителей:** ОБЯЗАТЕЛЬНЫЙ ПОДНАВЫК — используйте
> superpowers:subagent-driven-development (рекомендуется) или
> superpowers:executing-plans, чтобы выполнять план задача за задачей.
> Шаги размечены чекбоксами (`- [ ]`) для отслеживания.

**Цель:** веб-приложение, где собеседующий и кандидат правят общий код, видят и
слышат друг друга и могут запустить написанное на JS/TS.

**Архитектура:** одностраничное приложение на Vite + React + TypeScript. Текст
синхронизируется CRDT-документом Yjs, дельты которого едут через канал данных
LiveKit — тем же соединением, что и медиа. Модуль синхронизации отделён от
транспорта интерфейсом `Transport`, поэтому вся его логика покрывается
юнит-тестами на поддельной сети, без браузера и без LiveKit. Код выполняется в
Web Worker; `runCode` принимает фабрику воркера, поэтому тоже тестируется
подделкой.

**Стек:** Vite, React, TypeScript, Vitest, jsdom, Testing Library, Yjs,
y-codemirror.next, y-protocols, lib0, CodeMirror 6, livekit-client,
@livekit/components-react, livekit-server-sdk, sucrase, react-resizable-panels.

**Спека:** `docs/superpowers/specs/2026-08-30-pair-interview-editor-design.md`

## Глобальные ограничения

- Node.js 20 или новее: используется глобальный `crypto.getRandomValues`.
- TypeScript в режиме `strict`. Никаких `any` в экспортируемых сигнатурах.
- Версии зависимостей не пиним вручную: ставим актуальные через `npm install`,
  фиксация — в `package-lock.json`.
- Порог нарезки пакетов канала данных: **12 000 байт** полезной нагрузки
  (лимит LiveKit ≈ 15 КБ, остальное — запас под заголовок кадра).
- Время жизни незавершённой сборки сообщения: **30 000 мс**.
- Таймаут выполнения кода: **5 000 мс**.
- Троттлинг awareness: **50 мс**.
- Темы сообщений канала данных: `y-doc` (надёжно), `y-awareness` (ненадёжно).
- Секреты только в `.env`, в репозиторий кладётся лишь `.env.example`.
  `LIVEKIT_API_KEY` и `LIVEKIT_API_SECRET` не должны попадать в клиентский код:
  на фронт уходит только `VITE_LIVEKIT_URL`.
- Тексты интерфейса — на русском.
- Окружение тестов по умолчанию — `node`. Файлы, которым нужен DOM, начинаются
  строкой `// @vitest-environment jsdom`.
- После каждой задачи: тесты зелёные, отдельный коммит.

---

## Структура файлов

```
src/
  sync/
    framing.ts             нарезка и сборка сообщений канала данных
    protocol.ts            кодирование сообщений Yjs (sync + awareness)
    transport.ts           интерфейс Transport
    liveKitTransport.ts    реализация Transport поверх Room LiveKit
    provider.ts            LiveKitYjsProvider — связывает Y.Doc и Transport
  runner/
    types.ts               RunEvent, Language
    format.ts              человекочитаемое представление значений
    transpile.ts           срезание типов TypeScript
    execute.ts             выполнение кода и перехват console (тело воркера)
    worker.ts              точка входа Web Worker
    runCode.ts             запуск воркера, таймаут, отмена
  token/
    validate.ts            проверка параметров запроса токена
    createToken.ts         подпись JWT через livekit-server-sdk
    handleTokenRequest.ts  чистый обработчик запроса
    vitePlugin.ts          монтирование обработчика в dev-сервер Vite
  livekit/
    fetchToken.ts          запрос токена с клиента
  editor/
    languages.ts           карта языков и расширений CodeMirror
    CollabEditor.tsx       CodeMirror + привязка к Y.Doc
  ui/
    JoinScreen.tsx         экран входа
    Toolbar.tsx            верхняя панель
    OutputPanel.tsx        панель вывода
    Workspace.tsx          рабочая раскладка
  testing/
    fakeTransport.ts       поддельная сеть для тестов синхронизации
    fakeWorker.ts          поддельный воркер для тестов раннера
  App.tsx
  main.tsx
```

Тесты лежат рядом с кодом: `src/sync/framing.test.ts` и так далее.

---

### Задача 1: Каркас проекта

**Файлы:**
- Создать: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`,
  `.gitignore`, `.env.example`, `src/main.tsx`, `src/App.tsx`
- Тест: `src/smoke.test.ts`

**Интерфейсы:**
- Отдаёт: рабочие команды `npm run dev`, `npm test`, `npm run build`,
  `npm run typecheck`.

- [ ] **Шаг 1: Создать проект и поставить зависимости**

```bash
npm create vite@latest . -- --template react-ts
npm install
npm install yjs y-protocols y-codemirror.next lib0 \
  codemirror @codemirror/state @codemirror/view @codemirror/lang-javascript \
  livekit-client @livekit/components-react @livekit/components-styles \
  sucrase react-resizable-panels
npm install -D vitest jsdom @testing-library/react @testing-library/user-event \
  @testing-library/jest-dom livekit-server-sdk
```

`livekit-server-sdk` стоит в devDependencies: он используется только
dev-сервером Vite и тестами, в клиентский бандл не попадает.

- [ ] **Шаг 2: Настроить Vitest**

`vite.config.ts`:

```ts
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'node',
    setupFiles: ['./src/testSetup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
```

`src/testSetup.ts`:

```ts
import '@testing-library/jest-dom/vitest'
```

Добавить в `package.json` секцию `scripts`:

```json
{
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",
    "preview": "vite preview",
    "test": "vitest run",
    "test:watch": "vitest",
    "typecheck": "tsc --noEmit"
  }
}
```

- [ ] **Шаг 3: Написать падающий смоук-тест**

`src/smoke.test.ts`:

```ts
import { describe, expect, it } from 'vitest'

describe('каркас проекта', () => {
  it('запускает тесты', () => {
    expect(1 + 1).toBe(2)
  })
})
```

- [ ] **Шаг 4: Убедиться, что тесты проходят**

Запустить: `npm test`
Ожидается: 1 passed.

- [ ] **Шаг 5: Заполнить `.env.example`**

```
# URL проекта LiveKit Cloud или собственного сервера
VITE_LIVEKIT_URL=wss://example.livekit.cloud
# Ключи проекта LiveKit. Только для dev-сервера, в клиент не попадают.
LIVEKIT_API_KEY=
LIVEKIT_API_SECRET=
```

Убедиться, что в `.gitignore` есть строка `.env`.

- [ ] **Шаг 6: Коммит**

```bash
git add -A
git commit -m "chore: каркас проекта на Vite, React, TypeScript и Vitest"
```

---

### Задача 2: Нарезка и сборка сообщений

Самая ошибкоопасная часть транспорта: без неё большой документ молча не
доезжает. Никаких зависимостей от Yjs и LiveKit — чистые байты.

**Файлы:**
- Создать: `src/sync/framing.ts`
- Тест: `src/sync/framing.test.ts`

**Интерфейсы:**
- Отдаёт:
  - `MAX_PAYLOAD: number` — 12000
  - `FRAME_HEADER_SIZE: number` — 20
  - `frame(payload: Uint8Array, maxPayload?: number): Uint8Array[]`
  - `class Reassembler` с `push(frame: Uint8Array): Uint8Array | null`,
    `sweep(): void`, `pendingCount: number`,
    конструктор `new Reassembler({ ttlMs?: number, now?: () => number })`

- [ ] **Шаг 1: Написать падающие тесты**

`src/sync/framing.test.ts`:

```ts
import { beforeEach, describe, expect, it } from 'vitest'
import { FRAME_HEADER_SIZE, MAX_PAYLOAD, Reassembler, frame } from './framing'

const bytes = (n: number, fill = 7) => new Uint8Array(n).fill(fill)

describe('frame', () => {
  it('короткое сообщение помещается в один кадр', () => {
    expect(frame(bytes(10))).toHaveLength(1)
  })

  it('сообщение ровно на границе остаётся одним кадром', () => {
    expect(frame(bytes(100), 100)).toHaveLength(1)
  })

  it('сообщение на байт длиннее границы режется надвое', () => {
    expect(frame(bytes(101), 100)).toHaveLength(2)
  })

  it('длинное сообщение режется на нужное число кусков', () => {
    expect(frame(bytes(250), 100)).toHaveLength(3)
  })

  it('пустое сообщение даёт один кадр с одним заголовком', () => {
    const frames = frame(new Uint8Array(0))
    expect(frames).toHaveLength(1)
    expect(frames[0]).toHaveLength(FRAME_HEADER_SIZE)
  })

  it('все кадры одного сообщения имеют общий идентификатор', () => {
    const frames = frame(bytes(250), 100)
    const id = frames[0].slice(0, 16).toString()
    expect(frames.every((f) => f.slice(0, 16).toString() === id)).toBe(true)
  })

  it('разные сообщения получают разные идентификаторы', () => {
    const a = frame(bytes(10))[0].slice(0, 16).toString()
    const b = frame(bytes(10))[0].slice(0, 16).toString()
    expect(a).not.toBe(b)
  })

  it('отказывается резать сообщение на больше чем 65535 кусков', () => {
    expect(() => frame(bytes(70000), 1)).toThrow(/слишком большое/)
  })

  it('отказывается работать с неположительным размером куска', () => {
    expect(() => frame(bytes(10), 0)).toThrow()
  })
})

describe('Reassembler', () => {
  let r: Reassembler

  beforeEach(() => {
    r = new Reassembler()
  })

  it('возвращает односоставное сообщение сразу', () => {
    const payload = bytes(10, 3)
    expect(r.push(frame(payload)[0])).toEqual(payload)
  })

  it('не хранит состояние для односоставного сообщения', () => {
    r.push(frame(bytes(10))[0])
    expect(r.pendingCount).toBe(0)
  })

  it('собирает сообщение из нескольких кусков', () => {
    const payload = bytes(250, 5)
    const frames = frame(payload, 100)
    expect(r.push(frames[0])).toBeNull()
    expect(r.push(frames[1])).toBeNull()
    expect(r.push(frames[2])).toEqual(payload)
  })

  it('собирает сообщение при перемешанном порядке кусков', () => {
    const payload = bytes(250, 9)
    const [a, b, c] = frame(payload, 100)
    expect(r.push(c)).toBeNull()
    expect(r.push(a)).toBeNull()
    expect(r.push(b)).toEqual(payload)
  })

  it('игнорирует повторно пришедший кусок', () => {
    const payload = bytes(250, 4)
    const [a, b, c] = frame(payload, 100)
    r.push(a)
    r.push(a)
    r.push(b)
    expect(r.push(c)).toEqual(payload)
  })

  it('забывает сообщение после сборки', () => {
    const frames = frame(bytes(250), 100)
    frames.forEach((f) => r.push(f))
    expect(r.pendingCount).toBe(0)
  })

  it('собирает два сообщения, пришедшие вперемешку', () => {
    const first = bytes(250, 1)
    const second = bytes(250, 2)
    const f = frame(first, 100)
    const s = frame(second, 100)
    r.push(f[0])
    r.push(s[0])
    r.push(f[1])
    r.push(s[1])
    expect(r.push(s[2])).toEqual(second)
    expect(r.push(f[2])).toEqual(first)
  })

  it('отбрасывает кадр короче заголовка', () => {
    expect(r.push(new Uint8Array(5))).toBeNull()
  })

  it('отбрасывает кадр с номером куска больше их общего числа', () => {
    const f = frame(bytes(250), 100)[0]
    new DataView(f.buffer, f.byteOffset).setUint16(16, 9)
    expect(r.push(f)).toBeNull()
    expect(r.pendingCount).toBe(0)
  })

  it('отбрасывает кадр с нулевым числом кусков', () => {
    const f = frame(bytes(10))[0]
    new DataView(f.buffer, f.byteOffset).setUint16(18, 0)
    expect(r.push(f)).toBeNull()
  })

  it('выбрасывает недособранное сообщение по истечении срока', () => {
    let now = 0
    const timed = new Reassembler({ ttlMs: 1000, now: () => now })
    timed.push(frame(bytes(250), 100)[0])
    expect(timed.pendingCount).toBe(1)
    now = 1001
    timed.sweep()
    expect(timed.pendingCount).toBe(0)
  })

  it('не трогает свежие недособранные сообщения', () => {
    let now = 0
    const timed = new Reassembler({ ttlMs: 1000, now: () => now })
    timed.push(frame(bytes(250), 100)[0])
    now = 500
    timed.sweep()
    expect(timed.pendingCount).toBe(1)
  })

  it('порог нарезки по умолчанию оставляет запас под лимит LiveKit', () => {
    expect(MAX_PAYLOAD + FRAME_HEADER_SIZE).toBeLessThan(15000)
  })
})
```

- [ ] **Шаг 2: Убедиться, что тесты падают**

Запустить: `npx vitest run src/sync/framing.test.ts`
Ожидается: FAIL, `Failed to resolve import "./framing"`.

- [ ] **Шаг 3: Реализовать модуль**

`src/sync/framing.ts`:

```ts
export const MAX_PAYLOAD = 12_000
export const FRAME_HEADER_SIZE = 20

const ID_SIZE = 16
const MAX_CHUNKS = 0xffff
const DEFAULT_TTL_MS = 30_000

function randomId(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(ID_SIZE))
}

function idKey(frame: Uint8Array): string {
  let key = ''
  for (let i = 0; i < ID_SIZE; i++) key += frame[i].toString(16).padStart(2, '0')
  return key
}

export function frame(payload: Uint8Array, maxPayload = MAX_PAYLOAD): Uint8Array[] {
  if (!Number.isInteger(maxPayload) || maxPayload <= 0) {
    throw new Error('размер куска должен быть положительным целым')
  }
  const total = Math.max(1, Math.ceil(payload.length / maxPayload))
  if (total > MAX_CHUNKS) throw new Error('сообщение слишком большое для канала данных')

  const id = randomId()
  const frames: Uint8Array[] = []
  for (let index = 0; index < total; index++) {
    const chunk = payload.subarray(index * maxPayload, (index + 1) * maxPayload)
    const out = new Uint8Array(FRAME_HEADER_SIZE + chunk.length)
    out.set(id, 0)
    const view = new DataView(out.buffer)
    view.setUint16(ID_SIZE, index)
    view.setUint16(ID_SIZE + 2, total)
    out.set(chunk, FRAME_HEADER_SIZE)
    frames.push(out)
  }
  return frames
}

interface Pending {
  chunks: Array<Uint8Array | undefined>
  received: number
  size: number
  touchedAt: number
}

export class Reassembler {
  private readonly pending = new Map<string, Pending>()
  private readonly ttlMs: number
  private readonly now: () => number

  constructor(options: { ttlMs?: number; now?: () => number } = {}) {
    this.ttlMs = options.ttlMs ?? DEFAULT_TTL_MS
    this.now = options.now ?? (() => Date.now())
  }

  get pendingCount(): number {
    return this.pending.size
  }

  push(frame: Uint8Array): Uint8Array | null {
    this.sweep()
    if (frame.length < FRAME_HEADER_SIZE) return null

    const view = new DataView(frame.buffer, frame.byteOffset, frame.byteLength)
    const index = view.getUint16(ID_SIZE)
    const total = view.getUint16(ID_SIZE + 2)
    if (total === 0 || index >= total) return null

    const chunk = frame.subarray(FRAME_HEADER_SIZE)
    if (total === 1) return chunk.slice()

    const key = idKey(frame)
    let entry = this.pending.get(key)
    if (!entry) {
      entry = { chunks: new Array(total), received: 0, size: 0, touchedAt: this.now() }
      this.pending.set(key, entry)
    }
    if (entry.chunks.length !== total) return null
    if (entry.chunks[index]) return null

    entry.chunks[index] = chunk
    entry.received += 1
    entry.size += chunk.length
    entry.touchedAt = this.now()
    if (entry.received < total) return null

    const message = new Uint8Array(entry.size)
    let offset = 0
    for (const part of entry.chunks) {
      message.set(part as Uint8Array, offset)
      offset += (part as Uint8Array).length
    }
    this.pending.delete(key)
    return message
  }

  sweep(): void {
    const deadline = this.now() - this.ttlMs
    for (const [key, entry] of this.pending) {
      if (entry.touchedAt < deadline) this.pending.delete(key)
    }
  }
}
```

- [ ] **Шаг 4: Убедиться, что тесты проходят**

Запустить: `npx vitest run src/sync/framing.test.ts`
Ожидается: PASS, 21 тест.

- [ ] **Шаг 5: Коммит**

```bash
git add src/sync/framing.ts src/sync/framing.test.ts
git commit -m "feat(sync): нарезка и сборка сообщений канала данных"
```

---

### Задача 3: Кодирование сообщений Yjs

**Файлы:**
- Создать: `src/sync/protocol.ts`
- Тест: `src/sync/protocol.test.ts`

**Интерфейсы:**
- Отдаёт:
  - `MSG_SYNC = 0`, `MSG_AWARENESS = 1`
  - `encodeSyncStep1(doc: Y.Doc): Uint8Array`
  - `encodeUpdate(update: Uint8Array): Uint8Array`
  - `encodeAwareness(awareness: Awareness, clients: number[]): Uint8Array`
  - `applyMessage(message: Uint8Array, doc: Y.Doc, awareness: Awareness, origin: unknown): Uint8Array | null`
    — возвращает ответное сообщение, если протокол его требует, иначе `null`;
    на битых данных возвращает `null` и не бросает.

- [ ] **Шаг 1: Написать падающие тесты**

`src/sync/protocol.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { Awareness } from 'y-protocols/awareness'
import {
  applyMessage,
  encodeAwareness,
  encodeSyncStep1,
  encodeUpdate,
} from './protocol'

function makePeer() {
  const doc = new Y.Doc()
  return { doc, awareness: new Awareness(doc) }
}

describe('протокол синхронизации', () => {
  it('опоздавший получает уже написанный текст', () => {
    const a = makePeer()
    const b = makePeer()
    a.doc.getText('code').insert(0, 'привет')

    const step1 = encodeSyncStep1(b.doc)
    const reply = applyMessage(step1, a.doc, a.awareness, 'сеть')
    expect(reply).not.toBeNull()

    applyMessage(reply as Uint8Array, b.doc, b.awareness, 'сеть')
    expect(b.doc.getText('code').toString()).toBe('привет')
  })

  it('обмен пустыми документами не ломается', () => {
    const a = makePeer()
    const b = makePeer()
    const reply = applyMessage(encodeSyncStep1(b.doc), a.doc, a.awareness, 'сеть')
    if (reply) applyMessage(reply, b.doc, b.awareness, 'сеть')
    expect(b.doc.getText('code').toString()).toBe('')
  })

  it('дельта применяется на другой стороне', () => {
    const a = makePeer()
    const b = makePeer()
    let captured: Uint8Array | null = null
    a.doc.on('update', (update: Uint8Array) => {
      captured = update
    })
    a.doc.getText('code').insert(0, 'const x = 1')

    applyMessage(encodeUpdate(captured as unknown as Uint8Array), b.doc, b.awareness, 'сеть')
    expect(b.doc.getText('code').toString()).toBe('const x = 1')
  })

  it('применение дельты не требует ответа', () => {
    const a = makePeer()
    const b = makePeer()
    let captured: Uint8Array | null = null
    a.doc.on('update', (u: Uint8Array) => {
      captured = u
    })
    a.doc.getText('code').insert(0, 'x')
    expect(applyMessage(encodeUpdate(captured as unknown as Uint8Array), b.doc, b.awareness, 'сеть')).toBeNull()
  })

  it('повторное применение той же дельты ничего не меняет', () => {
    const a = makePeer()
    const b = makePeer()
    let captured: Uint8Array | null = null
    a.doc.on('update', (u: Uint8Array) => {
      captured = u
    })
    a.doc.getText('code').insert(0, 'abc')
    const message = encodeUpdate(captured as unknown as Uint8Array)
    applyMessage(message, b.doc, b.awareness, 'сеть')
    applyMessage(message, b.doc, b.awareness, 'сеть')
    expect(b.doc.getText('code').toString()).toBe('abc')
  })

  it('применённая дельта помечается указанным источником', () => {
    const a = makePeer()
    const b = makePeer()
    let captured: Uint8Array | null = null
    a.doc.on('update', (u: Uint8Array) => {
      captured = u
    })
    a.doc.getText('code').insert(0, 'y')

    const origins: unknown[] = []
    b.doc.on('update', (_u: Uint8Array, origin: unknown) => origins.push(origin))
    applyMessage(encodeUpdate(captured as unknown as Uint8Array), b.doc, b.awareness, 'сеть')
    expect(origins).toEqual(['сеть'])
  })

  it('состояние awareness доезжает до другой стороны', () => {
    const a = makePeer()
    const b = makePeer()
    a.awareness.setLocalStateField('user', { name: 'Михаил' })

    const message = encodeAwareness(a.awareness, [a.doc.clientID])
    applyMessage(message, b.doc, b.awareness, 'сеть')

    expect(b.awareness.getStates().get(a.doc.clientID)).toEqual({ user: { name: 'Михаил' } })
  })

  it('неизвестный тип сообщения игнорируется', () => {
    const a = makePeer()
    expect(applyMessage(new Uint8Array([99]), a.doc, a.awareness, 'сеть')).toBeNull()
  })

  it('мусорные байты не роняют разбор и не портят документ', () => {
    const a = makePeer()
    a.doc.getText('code').insert(0, 'цел')
    expect(applyMessage(new Uint8Array([0, 255, 255, 255, 7]), a.doc, a.awareness, 'сеть')).toBeNull()
    expect(a.doc.getText('code').toString()).toBe('цел')
  })

  it('пустое сообщение игнорируется', () => {
    const a = makePeer()
    expect(applyMessage(new Uint8Array(0), a.doc, a.awareness, 'сеть')).toBeNull()
  })
})
```

- [ ] **Шаг 2: Убедиться, что тесты падают**

Запустить: `npx vitest run src/sync/protocol.test.ts`
Ожидается: FAIL, модуль `./protocol` не найден.

- [ ] **Шаг 3: Реализовать модуль**

`src/sync/protocol.ts`:

```ts
import * as decoding from 'lib0/decoding'
import * as encoding from 'lib0/encoding'
import type * as Y from 'yjs'
import {
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
  type Awareness,
} from 'y-protocols/awareness'
import * as syncProtocol from 'y-protocols/sync'

export const MSG_SYNC = 0
export const MSG_AWARENESS = 1

export function encodeSyncStep1(doc: Y.Doc): Uint8Array {
  const encoder = encoding.createEncoder()
  encoding.writeVarUint(encoder, MSG_SYNC)
  syncProtocol.writeSyncStep1(encoder, doc)
  return encoding.toUint8Array(encoder)
}

export function encodeUpdate(update: Uint8Array): Uint8Array {
  const encoder = encoding.createEncoder()
  encoding.writeVarUint(encoder, MSG_SYNC)
  syncProtocol.writeUpdate(encoder, update)
  return encoding.toUint8Array(encoder)
}

export function encodeAwareness(awareness: Awareness, clients: number[]): Uint8Array {
  const encoder = encoding.createEncoder()
  encoding.writeVarUint(encoder, MSG_AWARENESS)
  encoding.writeVarUint8Array(encoder, encodeAwarenessUpdate(awareness, clients))
  return encoding.toUint8Array(encoder)
}

export function applyMessage(
  message: Uint8Array,
  doc: Y.Doc,
  awareness: Awareness,
  origin: unknown,
): Uint8Array | null {
  if (message.length === 0) return null
  try {
    const decoder = decoding.createDecoder(message)
    const type = decoding.readVarUint(decoder)
    if (type === MSG_SYNC) {
      const encoder = encoding.createEncoder()
      encoding.writeVarUint(encoder, MSG_SYNC)
      syncProtocol.readSyncMessage(decoder, encoder, doc, origin)
      // В энкодере лежит только тип сообщения — отвечать нечем.
      return encoding.length(encoder) > 1 ? encoding.toUint8Array(encoder) : null
    }
    if (type === MSG_AWARENESS) {
      applyAwarenessUpdate(awareness, decoding.readVarUint8Array(decoder), origin)
    }
    return null
  } catch (error) {
    console.warn('не удалось разобрать сообщение синхронизации', error)
    return null
  }
}
```

- [ ] **Шаг 4: Убедиться, что тесты проходят**

Запустить: `npx vitest run src/sync/protocol.test.ts`
Ожидается: PASS, 10 тестов.

- [ ] **Шаг 5: Коммит**

```bash
git add src/sync/protocol.ts src/sync/protocol.test.ts
git commit -m "feat(sync): кодирование и разбор сообщений Yjs"
```

---

### Задача 4: Интерфейс транспорта и поддельная сеть

Поддельная сеть — то, что позволяет тестировать всю синхронизацию без браузера
и без LiveKit. Она сама покрывается тестами, иначе ошибка в тестовой заглушке
будет выглядеть как ошибка в провайдере.

**Файлы:**
- Создать: `src/sync/transport.ts`, `src/testing/fakeTransport.ts`
- Тест: `src/testing/fakeTransport.test.ts`

**Интерфейсы:**
- Отдаёт:
  - `interface TransportMessage { topic: string; payload: Uint8Array; from: string }`
  - `interface SendOptions { reliable?: boolean; to?: string }`
  - `interface Transport` с `selfId: string`,
    `send(topic: string, payload: Uint8Array, options?: SendOptions): void`,
    `onMessage(handler: (m: TransportMessage) => void): () => void`,
    `onPeerJoin(handler: (peerId: string) => void): () => void`
  - `class FakeNetwork` с `join(id: string): FakeTransport`
  - `class FakeTransport implements Transport` с полем `sent: SentRecord[]`,
    где `interface SentRecord { topic: string; payload: Uint8Array; reliable: boolean; to?: string }`

- [ ] **Шаг 1: Написать падающие тесты**

`src/testing/fakeTransport.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import type { TransportMessage } from '../sync/transport'
import { FakeNetwork } from './fakeTransport'

const payload = new Uint8Array([1, 2, 3])

describe('поддельная сеть', () => {
  it('доставляет широковещательное сообщение другому участнику', () => {
    const net = new FakeNetwork()
    const a = net.join('a')
    const b = net.join('b')
    const received: TransportMessage[] = []
    b.onMessage((m) => received.push(m))

    a.send('y-doc', payload)
    expect(received).toEqual([{ topic: 'y-doc', payload, from: 'a' }])
  })

  it('не доставляет сообщение отправителю', () => {
    const net = new FakeNetwork()
    const a = net.join('a')
    net.join('b')
    const received: TransportMessage[] = []
    a.onMessage((m) => received.push(m))

    a.send('y-doc', payload)
    expect(received).toHaveLength(0)
  })

  it('адресное сообщение получает только адресат', () => {
    const net = new FakeNetwork()
    const a = net.join('a')
    const b = net.join('b')
    const c = net.join('c')
    const toB: TransportMessage[] = []
    const toC: TransportMessage[] = []
    b.onMessage((m) => toB.push(m))
    c.onMessage((m) => toC.push(m))

    a.send('y-doc', payload, { to: 'b' })
    expect(toB).toHaveLength(1)
    expect(toC).toHaveLength(0)
  })

  it('записывает отправленное для проверок', () => {
    const net = new FakeNetwork()
    const a = net.join('a')
    a.send('y-awareness', payload, { reliable: false })
    expect(a.sent).toEqual([
      { topic: 'y-awareness', payload, reliable: false, to: undefined },
    ])
  })

  it('по умолчанию отправка считается надёжной', () => {
    const net = new FakeNetwork()
    const a = net.join('a')
    a.send('y-doc', payload)
    expect(a.sent[0].reliable).toBe(true)
  })

  it('сообщает уже подключённым о новом участнике', () => {
    const net = new FakeNetwork()
    const a = net.join('a')
    const joined: string[] = []
    a.onPeerJoin((id) => joined.push(id))

    net.join('b')
    expect(joined).toEqual(['b'])
  })

  it('не сообщает новому участнику о нём самом', () => {
    const net = new FakeNetwork()
    net.join('a')
    const b = net.join('b')
    const joined: string[] = []
    b.onPeerJoin((id) => joined.push(id))
    expect(joined).toHaveLength(0)
  })

  it('отписка прекращает доставку', () => {
    const net = new FakeNetwork()
    const a = net.join('a')
    const b = net.join('b')
    const received: TransportMessage[] = []
    const off = b.onMessage((m) => received.push(m))

    off()
    a.send('y-doc', payload)
    expect(received).toHaveLength(0)
  })
})
```

- [ ] **Шаг 2: Убедиться, что тесты падают**

Запустить: `npx vitest run src/testing/fakeTransport.test.ts`
Ожидается: FAIL, модули не найдены.

- [ ] **Шаг 3: Реализовать интерфейс и заглушку**

`src/sync/transport.ts`:

```ts
export interface TransportMessage {
  topic: string
  payload: Uint8Array
  from: string
}

export interface SendOptions {
  /** true — с гарантией доставки, false — можно потерять. По умолчанию true. */
  reliable?: boolean
  /** Идентификатор получателя. Не указан — сообщение уходит всем. */
  to?: string
}

export interface Transport {
  readonly selfId: string
  send(topic: string, payload: Uint8Array, options?: SendOptions): void
  onMessage(handler: (message: TransportMessage) => void): () => void
  onPeerJoin(handler: (peerId: string) => void): () => void
}
```

`src/testing/fakeTransport.ts`:

```ts
import type { SendOptions, Transport, TransportMessage } from '../sync/transport'

export interface SentRecord {
  topic: string
  payload: Uint8Array
  reliable: boolean
  to?: string
}

export class FakeTransport implements Transport {
  readonly sent: SentRecord[] = []
  private readonly messageHandlers = new Set<(m: TransportMessage) => void>()
  private readonly joinHandlers = new Set<(peerId: string) => void>()

  constructor(
    readonly selfId: string,
    private readonly network: FakeNetwork,
  ) {}

  send(topic: string, payload: Uint8Array, options: SendOptions = {}): void {
    const reliable = options.reliable ?? true
    this.sent.push({ topic, payload, reliable, to: options.to })
    this.network.deliver({ topic, payload, from: this.selfId }, options.to)
  }

  onMessage(handler: (message: TransportMessage) => void): () => void {
    this.messageHandlers.add(handler)
    return () => this.messageHandlers.delete(handler)
  }

  onPeerJoin(handler: (peerId: string) => void): () => void {
    this.joinHandlers.add(handler)
    return () => this.joinHandlers.delete(handler)
  }

  /** @internal вызывается сетью */
  receive(message: TransportMessage): void {
    for (const handler of [...this.messageHandlers]) handler(message)
  }

  /** @internal вызывается сетью */
  peerJoined(peerId: string): void {
    for (const handler of [...this.joinHandlers]) handler(peerId)
  }
}

export class FakeNetwork {
  private readonly nodes = new Map<string, FakeTransport>()

  join(id: string): FakeTransport {
    const node = new FakeTransport(id, this)
    for (const existing of this.nodes.values()) existing.peerJoined(id)
    this.nodes.set(id, node)
    return node
  }

  /** @internal вызывается транспортом */
  deliver(message: TransportMessage, to?: string): void {
    for (const [id, node] of this.nodes) {
      if (id === message.from) continue
      if (to !== undefined && id !== to) continue
      node.receive(message)
    }
  }
}
```

- [ ] **Шаг 4: Убедиться, что тесты проходят**

Запустить: `npx vitest run src/testing/fakeTransport.test.ts`
Ожидается: PASS, 8 тестов.

- [ ] **Шаг 5: Коммит**

```bash
git add src/sync/transport.ts src/testing/fakeTransport.ts src/testing/fakeTransport.test.ts
git commit -m "feat(sync): интерфейс транспорта и поддельная сеть для тестов"
```

---

### Задача 5: Провайдер Yjs поверх транспорта

Сердце проекта. Тестируется целиком на поддельной сети — ни браузера, ни
LiveKit здесь не нужно.

**Файлы:**
- Создать: `src/sync/provider.ts`
- Тест: `src/sync/provider.test.ts`

**Интерфейсы:**
- Потребляет: `frame`, `Reassembler`, `MAX_PAYLOAD` из `./framing`;
  `encodeSyncStep1`, `encodeUpdate`, `encodeAwareness`, `applyMessage` из
  `./protocol`; `Transport` из `./transport`.
- Отдаёт:
  - `DOC_TOPIC = 'y-doc'`, `AWARENESS_TOPIC = 'y-awareness'`
  - `class LiveKitYjsProvider`, конструктор
    `(doc: Y.Doc, awareness: Awareness, transport: Transport, options?: ProviderOptions)`
  - `interface ProviderOptions { awarenessThrottleMs?: number; maxPayload?: number }`
  - методы `connect(): void`, `destroy(): void`

- [ ] **Шаг 1: Написать падающие тесты**

`src/sync/provider.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { Awareness } from 'y-protocols/awareness'
import { FakeNetwork, type FakeTransport } from '../testing/fakeTransport'
import { AWARENESS_TOPIC, DOC_TOPIC, LiveKitYjsProvider } from './provider'

interface Peer {
  doc: Y.Doc
  awareness: Awareness
  transport: FakeTransport
  provider: LiveKitYjsProvider
}

function makePeer(net: FakeNetwork, id: string): Peer {
  const doc = new Y.Doc()
  const awareness = new Awareness(doc)
  const transport = net.join(id)
  const provider = new LiveKitYjsProvider(doc, awareness, transport)
  return { doc, awareness, transport, provider }
}

const text = (peer: Peer) => peer.doc.getText('code').toString()

describe('LiveKitYjsProvider', () => {
  let net: FakeNetwork
  const peers: Peer[] = []

  beforeEach(() => {
    vi.useFakeTimers()
    net = new FakeNetwork()
    peers.length = 0
  })

  afterEach(() => {
    peers.forEach((p) => p.provider.destroy())
    vi.useRealTimers()
  })

  function connectedPeer(id: string): Peer {
    const peer = makePeer(net, id)
    peer.provider.connect()
    peers.push(peer)
    return peer
  }

  it('правка одного участника появляется у другого', () => {
    const a = connectedPeer('a')
    const b = connectedPeer('b')
    a.doc.getText('code').insert(0, 'const x = 1')
    expect(text(b)).toBe('const x = 1')
  })

  it('правки в обе стороны сходятся к одному тексту', () => {
    const a = connectedPeer('a')
    const b = connectedPeer('b')
    a.doc.getText('code').insert(0, 'aaa')
    b.doc.getText('code').insert(0, 'bbb')
    expect(text(a)).toBe(text(b))
  })

  it('подключившийся позже получает уже написанный текст', () => {
    const a = connectedPeer('a')
    a.doc.getText('code').insert(0, 'написано до входа')
    const b = connectedPeer('b')
    expect(text(b)).toBe('написано до входа')
  })

  it('документ больше порога нарезки доезжает целиком', () => {
    const a = connectedPeer('a')
    const big = 'x'.repeat(50_000)
    a.doc.getText('code').insert(0, big)
    const b = connectedPeer('b')
    expect(text(b)).toHaveLength(50_000)
  })

  it('три участника сходятся к одному тексту', () => {
    const a = connectedPeer('a')
    const b = connectedPeer('b')
    const c = connectedPeer('c')
    a.doc.getText('code').insert(0, '1')
    b.doc.getText('code').insert(0, '2')
    c.doc.getText('code').insert(0, '3')
    expect(text(a)).toBe(text(b))
    expect(text(b)).toBe(text(c))
  })

  it('правки документа уходят надёжной доставкой в тему y-doc', () => {
    const a = connectedPeer('a')
    connectedPeer('b')
    a.transport.sent.length = 0
    a.doc.getText('code').insert(0, 'q')
    expect(a.transport.sent[0]).toMatchObject({ topic: DOC_TOPIC, reliable: true })
  })

  it('состояние awareness доезжает до другого участника', () => {
    const a = connectedPeer('a')
    const b = connectedPeer('b')
    a.awareness.setLocalStateField('user', { name: 'Михаил' })
    vi.advanceTimersByTime(50)
    expect(b.awareness.getStates().get(a.doc.clientID)).toEqual({ user: { name: 'Михаил' } })
  })

  it('awareness уходит ненадёжной доставкой в свою тему', () => {
    const a = connectedPeer('a')
    connectedPeer('b')
    a.transport.sent.length = 0
    a.awareness.setLocalStateField('user', { name: 'Михаил' })
    vi.advanceTimersByTime(50)
    expect(a.transport.sent[0]).toMatchObject({ topic: AWARENESS_TOPIC, reliable: false })
  })

  it('несколько изменений awareness подряд склеиваются в одну отправку', () => {
    const a = connectedPeer('a')
    connectedPeer('b')
    a.transport.sent.length = 0
    for (let i = 0; i < 5; i++) a.awareness.setLocalStateField('cursor', { pos: i })
    vi.advanceTimersByTime(50)
    expect(a.transport.sent.filter((s) => s.topic === AWARENESS_TOPIC)).toHaveLength(1)
  })

  it('до истечения окна троттлинга awareness не отправляется', () => {
    const a = connectedPeer('a')
    connectedPeer('b')
    a.transport.sent.length = 0
    a.awareness.setLocalStateField('cursor', { pos: 1 })
    vi.advanceTimersByTime(20)
    expect(a.transport.sent).toHaveLength(0)
  })

  it('принятая правка не рассылается обратно', () => {
    const a = connectedPeer('a')
    const b = connectedPeer('b')
    b.transport.sent.length = 0
    a.doc.getText('code').insert(0, 'эхо?')
    expect(b.transport.sent).toHaveLength(0)
  })

  it('ответ на запрос состояния уходит адресно, а не всем', () => {
    const a = connectedPeer('a')
    a.doc.getText('code').insert(0, 'текст')
    a.transport.sent.length = 0
    connectedPeer('b')
    expect(a.transport.sent.every((s) => s.to === 'b')).toBe(true)
  })

  it('новому участнику отправляется запрос состояния', () => {
    const a = connectedPeer('a')
    a.transport.sent.length = 0
    a.transport.peerJoined('z')
    expect(a.transport.sent).toHaveLength(1)
    expect(a.transport.sent[0].to).toBe('z')
  })

  it('после destroy правки больше не отправляются', () => {
    const a = connectedPeer('a')
    connectedPeer('b')
    a.provider.destroy()
    a.transport.sent.length = 0
    a.doc.getText('code').insert(0, 'после смерти')
    expect(a.transport.sent).toHaveLength(0)
  })

  it('после destroy входящие сообщения не применяются', () => {
    const a = connectedPeer('a')
    const b = connectedPeer('b')
    b.provider.destroy()
    a.doc.getText('code').insert(0, 'молчание')
    expect(text(b)).toBe('')
  })

  it('битый кадр не роняет провайдер и не портит документ', () => {
    const a = connectedPeer('a')
    a.doc.getText('code').insert(0, 'цело')
    const b = net.join('b')
    expect(() => b.send(DOC_TOPIC, new Uint8Array([1, 2, 3, 4, 5]))).not.toThrow()
    expect(text(a)).toBe('цело')
  })

  it('сообщения из чужой темы игнорируются', () => {
    const a = connectedPeer('a')
    const outsider = net.join('outsider')
    outsider.send('другая-тема', new Uint8Array([0, 0]))
    expect(text(a)).toBe('')
  })
})
```

- [ ] **Шаг 2: Убедиться, что тесты падают**

Запустить: `npx vitest run src/sync/provider.test.ts`
Ожидается: FAIL, модуль `./provider` не найден.

- [ ] **Шаг 3: Реализовать провайдер**

`src/sync/provider.ts`:

```ts
import type * as Y from 'yjs'
import type { Awareness } from 'y-protocols/awareness'
import { MAX_PAYLOAD, Reassembler, frame } from './framing'
import {
  applyMessage,
  encodeAwareness,
  encodeSyncStep1,
  encodeUpdate,
} from './protocol'
import type { Transport } from './transport'

export const DOC_TOPIC = 'y-doc'
export const AWARENESS_TOPIC = 'y-awareness'
const DEFAULT_AWARENESS_THROTTLE_MS = 50

export interface ProviderOptions {
  awarenessThrottleMs?: number
  maxPayload?: number
}

export class LiveKitYjsProvider {
  private readonly reassembler = new Reassembler()
  private readonly unsubscribe: Array<() => void> = []
  private readonly pendingAwareness = new Set<number>()
  private readonly throttleMs: number
  private readonly maxPayload: number
  private awarenessTimer: ReturnType<typeof setTimeout> | null = null
  private destroyed = false

  constructor(
    private readonly doc: Y.Doc,
    private readonly awareness: Awareness,
    private readonly transport: Transport,
    options: ProviderOptions = {},
  ) {
    this.throttleMs = options.awarenessThrottleMs ?? DEFAULT_AWARENESS_THROTTLE_MS
    this.maxPayload = options.maxPayload ?? MAX_PAYLOAD

    this.doc.on('update', this.handleDocUpdate)
    this.awareness.on('update', this.handleAwarenessUpdate)
    this.unsubscribe.push(this.transport.onMessage(this.handleMessage))
    this.unsubscribe.push(this.transport.onPeerJoin(this.handlePeerJoin))
  }

  /** Запрашивает у остальных участников то, чего у нас ещё нет. */
  connect(): void {
    if (this.destroyed) return
    this.publish(DOC_TOPIC, encodeSyncStep1(this.doc), true)
    if (this.awareness.getLocalState() !== null) {
      this.publish(
        AWARENESS_TOPIC,
        encodeAwareness(this.awareness, [this.doc.clientID]),
        false,
      )
    }
  }

  destroy(): void {
    if (this.destroyed) return
    this.destroyed = true
    if (this.awarenessTimer !== null) clearTimeout(this.awarenessTimer)
    this.doc.off('update', this.handleDocUpdate)
    this.awareness.off('update', this.handleAwarenessUpdate)
    for (const off of this.unsubscribe) off()
    this.unsubscribe.length = 0
  }

  private publish(topic: string, message: Uint8Array, reliable: boolean, to?: string): void {
    for (const part of frame(message, this.maxPayload)) {
      this.transport.send(topic, part, { reliable, to })
    }
  }

  private readonly handleDocUpdate = (update: Uint8Array, origin: unknown): void => {
    // origin === this означает, что правка пришла из сети: обратно её не шлём.
    if (this.destroyed || origin === this) return
    this.publish(DOC_TOPIC, encodeUpdate(update), true)
  }

  private readonly handleAwarenessUpdate = (
    changes: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown,
  ): void => {
    if (this.destroyed || origin === this) return
    for (const client of [...changes.added, ...changes.updated, ...changes.removed]) {
      this.pendingAwareness.add(client)
    }
    if (this.awarenessTimer !== null) return
    this.awarenessTimer = setTimeout(this.flushAwareness, this.throttleMs)
  }

  private readonly flushAwareness = (): void => {
    this.awarenessTimer = null
    if (this.destroyed || this.pendingAwareness.size === 0) return
    const clients = [...this.pendingAwareness]
    this.pendingAwareness.clear()
    this.publish(AWARENESS_TOPIC, encodeAwareness(this.awareness, clients), false)
  }

  private readonly handleMessage = ({
    topic,
    payload,
    from,
  }: {
    topic: string
    payload: Uint8Array
    from: string
  }): void => {
    if (this.destroyed) return
    if (topic !== DOC_TOPIC && topic !== AWARENESS_TOPIC) return

    const message = this.reassembler.push(payload)
    if (message === null) return

    const reply = applyMessage(message, this.doc, this.awareness, this)
    if (reply !== null) this.publish(DOC_TOPIC, reply, true, from)
  }

  private readonly handlePeerJoin = (peerId: string): void => {
    if (this.destroyed) return
    this.publish(DOC_TOPIC, encodeSyncStep1(this.doc), true, peerId)
  }
}
```

- [ ] **Шаг 4: Убедиться, что тесты проходят**

Запустить: `npx vitest run src/sync/provider.test.ts`
Ожидается: PASS, 17 тестов.

- [ ] **Шаг 5: Коммит**

```bash
git add src/sync/provider.ts src/sync/provider.test.ts
git commit -m "feat(sync): провайдер Yjs поверх абстрактного транспорта"
```

---

### Задача 6: Транспорт поверх комнаты LiveKit

**Файлы:**
- Создать: `src/sync/liveKitTransport.ts`
- Тест: `src/sync/liveKitTransport.test.ts`

**Интерфейсы:**
- Потребляет: `Transport`, `SendOptions`, `TransportMessage` из `./transport`.
- Отдаёт:
  - `interface RoomLike` — минимальная часть `Room` LiveKit, нужная транспорту
  - `class LiveKitTransport implements Transport`, конструктор `(room: RoomLike)`

Имена событий: `RoomEvent.DataReceived === 'dataReceived'`,
`RoomEvent.ParticipantConnected === 'participantConnected'`. В тестах поддельная
комната работает с этими строками.

- [ ] **Шаг 1: Написать падающие тесты**

`src/sync/liveKitTransport.test.ts`:

```ts
import { describe, expect, it, vi } from 'vitest'
import type { TransportMessage } from './transport'
import { LiveKitTransport, type RoomLike } from './liveKitTransport'

interface PublishCall {
  payload: Uint8Array
  options: { reliable?: boolean; topic?: string; destinationIdentities?: string[] }
}

function makeRoom(identity = 'я') {
  const handlers = new Map<string, Array<(...args: unknown[]) => void>>()
  const published: PublishCall[] = []
  const room: RoomLike = {
    localParticipant: {
      identity,
      publishData: (payload, options) => {
        published.push({ payload, options })
        return Promise.resolve()
      },
    },
    on: (event, cb) => {
      const list = handlers.get(event) ?? []
      list.push(cb)
      handlers.set(event, list)
    },
    off: (event, cb) => {
      handlers.set(event, (handlers.get(event) ?? []).filter((h) => h !== cb))
    },
  }
  const emit = (event: string, ...args: unknown[]) => {
    for (const cb of handlers.get(event) ?? []) cb(...args)
  }
  return { room, published, emit, handlers }
}

const payload = new Uint8Array([4, 2])

describe('LiveKitTransport', () => {
  it('отдаёт идентификатор локального участника', () => {
    const { room } = makeRoom('михаил#ab12')
    expect(new LiveKitTransport(room).selfId).toBe('михаил#ab12')
  })

  it('отправляет данные с указанной темой', () => {
    const { room, published } = makeRoom()
    new LiveKitTransport(room).send('y-doc', payload)
    expect(published[0].options.topic).toBe('y-doc')
    expect(published[0].payload).toBe(payload)
  })

  it('по умолчанию отправляет надёжно', () => {
    const { room, published } = makeRoom()
    new LiveKitTransport(room).send('y-doc', payload)
    expect(published[0].options.reliable).toBe(true)
  })

  it('передаёт признак ненадёжной доставки', () => {
    const { room, published } = makeRoom()
    new LiveKitTransport(room).send('y-awareness', payload, { reliable: false })
    expect(published[0].options.reliable).toBe(false)
  })

  it('адресное сообщение уходит одному получателю', () => {
    const { room, published } = makeRoom()
    new LiveKitTransport(room).send('y-doc', payload, { to: 'кандидат#77' })
    expect(published[0].options.destinationIdentities).toEqual(['кандидат#77'])
  })

  it('широковещательное сообщение не указывает получателей', () => {
    const { room, published } = makeRoom()
    new LiveKitTransport(room).send('y-doc', payload)
    expect(published[0].options.destinationIdentities).toBeUndefined()
  })

  it('пробрасывает входящие данные с темой и отправителем', () => {
    const { room, emit } = makeRoom()
    const received: TransportMessage[] = []
    new LiveKitTransport(room).onMessage((m) => received.push(m))

    emit('dataReceived', payload, { identity: 'кандидат#77' }, undefined, 'y-doc')
    expect(received).toEqual([{ topic: 'y-doc', payload, from: 'кандидат#77' }])
  })

  it('данные без темы получают пустую тему и не роняют обработчик', () => {
    const { room, emit } = makeRoom()
    const received: TransportMessage[] = []
    new LiveKitTransport(room).onMessage((m) => received.push(m))

    emit('dataReceived', payload, undefined, undefined, undefined)
    expect(received).toEqual([{ topic: '', payload, from: '' }])
  })

  it('сообщает о подключении участника', () => {
    const { room, emit } = makeRoom()
    const joined: string[] = []
    new LiveKitTransport(room).onPeerJoin((id) => joined.push(id))

    emit('participantConnected', { identity: 'кандидат#77' })
    expect(joined).toEqual(['кандидат#77'])
  })

  it('отписка снимает обработчик с комнаты', () => {
    const { room, emit, handlers } = makeRoom()
    const received: TransportMessage[] = []
    const off = new LiveKitTransport(room).onMessage((m) => received.push(m))

    off()
    emit('dataReceived', payload, { identity: 'кто-то' }, undefined, 'y-doc')
    expect(received).toHaveLength(0)
    expect(handlers.get('dataReceived')).toHaveLength(0)
  })

  it('отказ публикации не выбрасывает исключение наружу', async () => {
    const { room } = makeRoom()
    room.localParticipant.publishData = () => Promise.reject(new Error('нет связи'))
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})

    expect(() => new LiveKitTransport(room).send('y-doc', payload)).not.toThrow()
    await Promise.resolve()
    expect(warn).toHaveBeenCalled()
    warn.mockRestore()
  })
})
```

- [ ] **Шаг 2: Убедиться, что тесты падают**

Запустить: `npx vitest run src/sync/liveKitTransport.test.ts`
Ожидается: FAIL, модуль не найден.

- [ ] **Шаг 3: Реализовать транспорт**

`src/sync/liveKitTransport.ts`:

```ts
import type { SendOptions, Transport, TransportMessage } from './transport'

const DATA_RECEIVED = 'dataReceived'
const PARTICIPANT_CONNECTED = 'participantConnected'

export interface RoomLike {
  localParticipant: {
    identity: string
    publishData(
      payload: Uint8Array,
      options: { reliable?: boolean; topic?: string; destinationIdentities?: string[] },
    ): Promise<void>
  }
  on(event: string, callback: (...args: never[]) => void): void
  off(event: string, callback: (...args: never[]) => void): void
}

export class LiveKitTransport implements Transport {
  constructor(private readonly room: RoomLike) {}

  get selfId(): string {
    return this.room.localParticipant.identity
  }

  send(topic: string, payload: Uint8Array, options: SendOptions = {}): void {
    this.room.localParticipant
      .publishData(payload, {
        reliable: options.reliable ?? true,
        topic,
        destinationIdentities: options.to === undefined ? undefined : [options.to],
      })
      .catch((error: unknown) => {
        console.warn('не удалось отправить данные в комнату', error)
      })
  }

  onMessage(handler: (message: TransportMessage) => void): () => void {
    const callback = (
      payload: Uint8Array,
      participant: { identity: string } | undefined,
      _kind: unknown,
      topic: string | undefined,
    ): void => {
      handler({ topic: topic ?? '', payload, from: participant?.identity ?? '' })
    }
    this.room.on(DATA_RECEIVED, callback as (...args: never[]) => void)
    return () => this.room.off(DATA_RECEIVED, callback as (...args: never[]) => void)
  }

  onPeerJoin(handler: (peerId: string) => void): () => void {
    const callback = (participant: { identity: string }): void => handler(participant.identity)
    this.room.on(PARTICIPANT_CONNECTED, callback as (...args: never[]) => void)
    return () => this.room.off(PARTICIPANT_CONNECTED, callback as (...args: never[]) => void)
  }
}
```

- [ ] **Шаг 4: Убедиться, что тесты проходят**

Запустить: `npx vitest run src/sync/liveKitTransport.test.ts`
Ожидается: PASS, 11 тестов.

- [ ] **Шаг 5: Коммит**

```bash
git add src/sync/liveKitTransport.ts src/sync/liveKitTransport.test.ts
git commit -m "feat(sync): транспорт поверх канала данных LiveKit"
```

---

### Задача 7: Представление значений в панели вывода

`console.log({ a: 1 })` должен показать `{ a: 1 }`, а не `[object Object]`.

**Файлы:**
- Создать: `src/runner/format.ts`
- Тест: `src/runner/format.test.ts`

**Интерфейсы:**
- Отдаёт: `formatValue(value: unknown): string`,
  `formatArgs(args: unknown[]): string` — склейка через пробел.

- [ ] **Шаг 1: Написать падающие тесты**

`src/runner/format.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { formatArgs, formatValue } from './format'

describe('formatValue', () => {
  it('строку верхнего уровня печатает без кавычек', () => {
    expect(formatValue('привет')).toBe('привет')
  })

  it('строку внутри структуры печатает в кавычках', () => {
    expect(formatValue(['привет'])).toBe('["привет"]')
  })

  it('печатает числа', () => {
    expect(formatValue(42)).toBe('42')
  })

  it('печатает NaN и бесконечность', () => {
    expect(formatValue(NaN)).toBe('NaN')
    expect(formatValue(Infinity)).toBe('Infinity')
  })

  it('различает null и undefined', () => {
    expect(formatValue(null)).toBe('null')
    expect(formatValue(undefined)).toBe('undefined')
  })

  it('печатает булевы значения', () => {
    expect(formatValue(true)).toBe('true')
  })

  it('печатает bigint с суффиксом', () => {
    expect(formatValue(10n)).toBe('10n')
  })

  it('печатает символ', () => {
    expect(formatValue(Symbol('метка'))).toBe('Symbol(метка)')
  })

  it('печатает функцию по имени', () => {
    function сумма() {}
    expect(formatValue(сумма)).toBe('[Function: сумма]')
  })

  it('печатает анонимную функцию', () => {
    expect(formatValue(() => {})).toBe('[Function: анонимная]')
  })

  it('печатает массив', () => {
    expect(formatValue([1, 2, 3])).toBe('[1, 2, 3]')
  })

  it('печатает пустой массив', () => {
    expect(formatValue([])).toBe('[]')
  })

  it('печатает объект', () => {
    expect(formatValue({ a: 1, b: 'два' })).toBe('{ a: 1, b: "два" }')
  })

  it('печатает пустой объект', () => {
    expect(formatValue({})).toBe('{}')
  })

  it('печатает вложенные структуры', () => {
    expect(formatValue({ список: [1, { x: 2 }] })).toBe('{ список: [1, { x: 2 }] }')
  })

  it('печатает Map', () => {
    expect(formatValue(new Map([['ключ', 1]]))).toBe('Map(1) { "ключ" => 1 }')
  })

  it('печатает Set', () => {
    expect(formatValue(new Set([1, 2]))).toBe('Set(2) { 1, 2 }')
  })

  it('печатает ошибку с именем и сообщением', () => {
    expect(formatValue(new TypeError('плохой тип'))).toBe('TypeError: плохой тип')
  })

  it('обрывает циклическую ссылку', () => {
    const цикл: Record<string, unknown> = {}
    цикл.сам = цикл
    expect(formatValue(цикл)).toBe('{ сам: [Circular] }')
  })

  it('обрывает слишком глубокую вложенность', () => {
    expect(formatValue({ a: { b: { c: { d: 1 } } } })).toBe('{ a: { b: { c: [Object] } } }')
  })
})

describe('formatArgs', () => {
  it('склеивает аргументы пробелом', () => {
    expect(formatArgs(['итого:', 5])).toBe('итого: 5')
  })

  it('на пустом списке даёт пустую строку', () => {
    expect(formatArgs([])).toBe('')
  })
})
```

- [ ] **Шаг 2: Убедиться, что тесты падают**

Запустить: `npx vitest run src/runner/format.test.ts`
Ожидается: FAIL, модуль не найден.

- [ ] **Шаг 3: Реализовать модуль**

`src/runner/format.ts`:

```ts
const MAX_DEPTH = 3

export function formatArgs(args: unknown[]): string {
  return args.map((arg) => formatValue(arg)).join(' ')
}

export function formatValue(value: unknown): string {
  return format(value, 0, new Set())
}

function format(value: unknown, depth: number, seen: Set<object>): string {
  if (value === null) return 'null'
  if (value === undefined) return 'undefined'

  switch (typeof value) {
    case 'string':
      return depth === 0 ? value : JSON.stringify(value)
    case 'number':
    case 'boolean':
      return String(value)
    case 'bigint':
      return `${value}n`
    case 'symbol':
      return value.toString()
    case 'function':
      return `[Function: ${value.name || 'анонимная'}]`
  }

  const object = value as object
  if (seen.has(object)) return '[Circular]'
  if (value instanceof Error) return `${value.name}: ${value.message}`
  if (depth >= MAX_DEPTH) return Array.isArray(value) ? '[Array]' : '[Object]'

  seen.add(object)
  try {
    if (Array.isArray(value)) {
      return `[${value.map((item) => format(item, depth + 1, seen)).join(', ')}]`
    }
    if (value instanceof Map) {
      const entries = [...value.entries()].map(
        ([k, v]) => `${format(k, depth + 1, seen)} => ${format(v, depth + 1, seen)}`,
      )
      return `Map(${value.size}) {${entries.length ? ` ${entries.join(', ')} ` : ''}}`
    }
    if (value instanceof Set) {
      const items = [...value].map((item) => format(item, depth + 1, seen))
      return `Set(${value.size}) {${items.length ? ` ${items.join(', ')} ` : ''}}`
    }
    const entries = Object.entries(value as Record<string, unknown>).map(
      ([k, v]) => `${k}: ${format(v, depth + 1, seen)}`,
    )
    return entries.length === 0 ? '{}' : `{ ${entries.join(', ')} }`
  } finally {
    seen.delete(object)
  }
}
```

- [ ] **Шаг 4: Убедиться, что тесты проходят**

Запустить: `npx vitest run src/runner/format.test.ts`
Ожидается: PASS, 22 теста.

- [ ] **Шаг 5: Коммит**

```bash
git add src/runner/format.ts src/runner/format.test.ts
git commit -m "feat(runner): человекочитаемое представление значений"
```

---

### Задача 8: Срезание типов TypeScript

**Файлы:**
- Создать: `src/runner/types.ts`, `src/runner/transpile.ts`
- Тест: `src/runner/transpile.test.ts`

**Интерфейсы:**
- Отдаёт из `types.ts`:
  - `type Language = 'javascript' | 'typescript'`
  - `type RunEvent =
      | { type: 'log'; level: 'log' | 'warn' | 'error'; text: string }
      | { type: 'error'; message: string; stack?: string }
      | { type: 'timeout' }
      | { type: 'done' }`
- Отдаёт из `transpile.ts`: `transpile(code: string, language: Language): string`

- [ ] **Шаг 1: Написать падающие тесты**

`src/runner/transpile.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { transpile } from './transpile'

describe('transpile', () => {
  it('возвращает JavaScript без изменений', () => {
    const code = 'const x = 1\nconsole.log(x)'
    expect(transpile(code, 'javascript')).toBe(code)
  })

  it('срезает аннотацию типа переменной', () => {
    const result = transpile('const x: number = 1', 'typescript')
    expect(result).toContain('const x')
    expect(result).not.toContain(': number')
  })

  it('срезает типы параметров и возвращаемого значения', () => {
    const result = transpile('function f(a: string): string { return a }', 'typescript')
    expect(result).not.toContain('string')
  })

  it('убирает объявление интерфейса', () => {
    const result = transpile('interface Точка { x: number }\nconst t = 1', 'typescript')
    expect(result).not.toContain('interface')
    expect(result).toContain('const t = 1')
  })

  it('убирает объявление типа', () => {
    const result = transpile('type Имя = string\nconst n = 1', 'typescript')
    expect(result).not.toContain('type Имя')
  })

  it('сохраняет исполняемый код перечисления', () => {
    const result = transpile('enum Цвет { Красный }\nconsole.log(Цвет.Красный)', 'typescript')
    expect(result).toContain('Цвет')
  })

  it('не проверяет типы: заведомо неверное присваивание проходит', () => {
    expect(() => transpile('const x: number = "строка"', 'typescript')).not.toThrow()
  })

  it('на синтаксической ошибке бросает понятное исключение', () => {
    expect(() => transpile('const x = (', 'typescript')).toThrow(/Ошибка разбора кода/)
  })

  it('пустой код остаётся пустым', () => {
    expect(transpile('', 'typescript').trim()).toBe('')
  })
})
```

- [ ] **Шаг 2: Убедиться, что тесты падают**

Запустить: `npx vitest run src/runner/transpile.test.ts`
Ожидается: FAIL, модуль не найден.

- [ ] **Шаг 3: Реализовать модули**

`src/runner/types.ts`:

```ts
export type Language = 'javascript' | 'typescript'

export type RunEvent =
  | { type: 'log'; level: 'log' | 'warn' | 'error'; text: string }
  | { type: 'error'; message: string; stack?: string }
  | { type: 'timeout' }
  | { type: 'done' }
```

`src/runner/transpile.ts`:

```ts
import { transform } from 'sucrase'
import type { Language } from './types'

export function transpile(code: string, language: Language): string {
  if (language === 'javascript') return code
  try {
    return transform(code, {
      transforms: ['typescript'],
      disableESTransforms: true,
    }).code
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(`Ошибка разбора кода: ${message}`)
  }
}
```

- [ ] **Шаг 4: Убедиться, что тесты проходят**

Запустить: `npx vitest run src/runner/transpile.test.ts`
Ожидается: PASS, 9 тестов.

- [ ] **Шаг 5: Коммит**

```bash
git add src/runner/types.ts src/runner/transpile.ts src/runner/transpile.test.ts
git commit -m "feat(runner): срезание типов TypeScript через sucrase"
```

---

### Задача 9: Выполнение кода и перехват вывода

`executeCode` — это тело воркера, вынесенное в обычную функцию, поэтому
тестируется без всякого Worker.

**Файлы:**
- Создать: `src/runner/execute.ts`, `src/runner/worker.ts`
- Тест: `src/runner/execute.test.ts`

**Интерфейсы:**
- Потребляет: `formatArgs` из `./format`, `RunEvent` из `./types`.
- Отдаёт: `executeCode(code: string, post: (event: RunEvent) => void): Promise<void>`

Известное ограничение, зафиксированное в тестах: `await` внутри кода
поддерживается, а вывод из `setTimeout`, сработавшего после завершения кода,
не гарантируется — к этому моменту воркер уже остановлен.

- [ ] **Шаг 1: Написать падающие тесты**

`src/runner/execute.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import type { RunEvent } from './types'
import { executeCode } from './execute'

async function run(code: string): Promise<RunEvent[]> {
  const events: RunEvent[] = []
  await executeCode(code, (event) => events.push(event))
  return events
}

describe('executeCode', () => {
  it('пробрасывает console.log', async () => {
    expect(await run('console.log("привет")')).toContainEqual({
      type: 'log',
      level: 'log',
      text: 'привет',
    })
  })

  it('различает уровни вывода', async () => {
    const events = await run('console.warn("ай"); console.error("беда")')
    expect(events).toContainEqual({ type: 'log', level: 'warn', text: 'ай' })
    expect(events).toContainEqual({ type: 'log', level: 'error', text: 'беда' })
  })

  it('склеивает несколько аргументов', async () => {
    expect(await run('console.log("итого:", 5)')).toContainEqual({
      type: 'log',
      level: 'log',
      text: 'итого: 5',
    })
  })

  it('форматирует объекты, а не печатает [object Object]', async () => {
    expect(await run('console.log({ a: 1 })')).toContainEqual({
      type: 'log',
      level: 'log',
      text: '{ a: 1 }',
    })
  })

  it('сообщает о синхронной ошибке', async () => {
    const events = await run('throw new Error("сломалось")')
    const error = events.find((e) => e.type === 'error')
    expect(error).toMatchObject({ type: 'error', message: 'Error: сломалось' })
  })

  it('прикладывает стек к ошибке', async () => {
    const events = await run('throw new Error("со стеком")')
    const error = events.find((e) => e.type === 'error') as { stack?: string }
    expect(error.stack).toBeTruthy()
  })

  it('сообщает об обращении к неизвестной переменной', async () => {
    const events = await run('несуществующая()')
    expect(events.find((e) => e.type === 'error')).toMatchObject({
      message: expect.stringContaining('ReferenceError'),
    })
  })

  it('всегда завершает выполнение событием done', async () => {
    const events = await run('console.log(1)')
    expect(events.at(-1)).toEqual({ type: 'done' })
  })

  it('шлёт done ровно один раз, даже при ошибке', async () => {
    const events = await run('throw new Error("раз")')
    expect(events.filter((e) => e.type === 'done')).toHaveLength(1)
  })

  it('поддерживает await внутри кода', async () => {
    const events = await run('const v = await Promise.resolve(7); console.log(v)')
    expect(events).toContainEqual({ type: 'log', level: 'log', text: '7' })
  })

  it('сообщает об отклонённом промисе', async () => {
    const events = await run('await Promise.reject(new Error("отказ"))')
    expect(events.find((e) => e.type === 'error')).toMatchObject({
      message: 'Error: отказ',
    })
  })

  it('возвращает console в исходное состояние', async () => {
    const original = console.log
    await run('console.log("подмена")')
    expect(console.log).toBe(original)
  })

  it('возвращает console в исходное состояние даже после ошибки', async () => {
    const original = console.log
    await run('throw new Error("ой")')
    expect(console.log).toBe(original)
  })

  it('пустой код завершается без ошибок', async () => {
    expect(await run('')).toEqual([{ type: 'done' }])
  })
})
```

- [ ] **Шаг 2: Убедиться, что тесты падают**

Запустить: `npx vitest run src/runner/execute.test.ts`
Ожидается: FAIL, модуль не найден.

- [ ] **Шаг 3: Реализовать выполнение и точку входа воркера**

`src/runner/execute.ts`:

```ts
import { formatArgs } from './format'
import type { RunEvent } from './types'

type Level = 'log' | 'warn' | 'error'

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
```

`src/runner/worker.ts`:

```ts
import { executeCode } from './execute'
import type { RunEvent } from './types'

self.onmessage = (event: MessageEvent<{ code: string }>) => {
  void executeCode(event.data.code, (runEvent: RunEvent) => self.postMessage(runEvent))
}
```

- [ ] **Шаг 4: Убедиться, что тесты проходят**

Запустить: `npx vitest run src/runner/execute.test.ts`
Ожидается: PASS, 14 тестов.

- [ ] **Шаг 5: Коммит**

```bash
git add src/runner/execute.ts src/runner/worker.ts src/runner/execute.test.ts
git commit -m "feat(runner): выполнение кода с перехватом вывода"
```

---

### Задача 10: Запуск воркера, таймаут и отмена

**Файлы:**
- Создать: `src/runner/runCode.ts`, `src/testing/fakeWorker.ts`
- Тест: `src/runner/runCode.test.ts`

**Интерфейсы:**
- Потребляет: `transpile` из `./transpile`, `RunEvent` и `Language` из `./types`.
- Отдаёт:
  - `interface WorkerLike` с `postMessage`, `terminate`, `onmessage`, `onerror`
  - `interface RunOptions { timeoutMs?: number; spawnWorker?: () => WorkerLike }`
  - `interface RunHandle { cancel(): void }`
  - `runCode(code: string, language: Language, onEvent: (e: RunEvent) => void, options?: RunOptions): RunHandle`
  - `RUN_TIMEOUT_MS = 5000`
- Отдаёт из `fakeWorker.ts`: `class FakeWorker implements WorkerLike` с полями
  `posted: unknown[]`, `terminated: boolean` и методами `emit(event: RunEvent)`,
  `fail(error: unknown)`.

- [ ] **Шаг 1: Написать падающие тесты**

`src/runner/runCode.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FakeWorker } from '../testing/fakeWorker'
import type { RunEvent } from './types'
import { runCode } from './runCode'

describe('runCode', () => {
  let worker: FakeWorker
  let workers: FakeWorker[]
  let events: RunEvent[]

  const spawnWorker = () => {
    worker = new FakeWorker()
    workers.push(worker)
    return worker
  }

  beforeEach(() => {
    vi.useFakeTimers()
    workers = []
    events = []
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const start = (code = 'console.log(1)', language: 'javascript' | 'typescript' = 'javascript') =>
    runCode(code, language, (e) => events.push(e), { spawnWorker })

  it('передаёт код воркеру', () => {
    start('console.log("привет")')
    expect(worker.posted).toEqual([{ code: 'console.log("привет")' }])
  })

  it('передаёт воркеру код без типов', () => {
    start('const x: number = 1', 'typescript')
    expect((worker.posted[0] as { code: string }).code).not.toContain(': number')
  })

  it('пробрасывает вывод воркера наружу', () => {
    start()
    worker.emit({ type: 'log', level: 'log', text: 'привет' })
    expect(events).toContainEqual({ type: 'log', level: 'log', text: 'привет' })
  })

  it('останавливает воркер после его завершения', () => {
    start()
    worker.emit({ type: 'done' })
    expect(worker.terminated).toBe(true)
  })

  it('передаёт наружу событие завершения', () => {
    start()
    worker.emit({ type: 'done' })
    expect(events.at(-1)).toEqual({ type: 'done' })
  })

  it('по истечении таймаута сообщает о превышении лимита', () => {
    start('while (true) {}')
    vi.advanceTimersByTime(5000)
    expect(events).toEqual([{ type: 'timeout' }, { type: 'done' }])
  })

  it('по истечении таймаута убивает воркер', () => {
    start('while (true) {}')
    vi.advanceTimersByTime(5000)
    expect(worker.terminated).toBe(true)
  })

  it('до истечения таймаута ничего не происходит', () => {
    start('while (true) {}')
    vi.advanceTimersByTime(4999)
    expect(events).toHaveLength(0)
  })

  it('после нормального завершения таймаут не срабатывает', () => {
    start()
    worker.emit({ type: 'done' })
    events.length = 0
    vi.advanceTimersByTime(10_000)
    expect(events).toHaveLength(0)
  })

  it('уважает заданный таймаут', () => {
    runCode('x', 'javascript', (e) => events.push(e), { spawnWorker, timeoutMs: 100 })
    vi.advanceTimersByTime(100)
    expect(events).toContainEqual({ type: 'timeout' })
  })

  it('cancel останавливает воркер', () => {
    const handle = start()
    handle.cancel()
    expect(worker.terminated).toBe(true)
  })

  it('после cancel события воркера игнорируются', () => {
    const handle = start()
    handle.cancel()
    worker.emit({ type: 'log', level: 'log', text: 'поздно' })
    expect(events).toHaveLength(0)
  })

  it('повторный done не дублирует событие завершения', () => {
    start()
    worker.emit({ type: 'done' })
    worker.emit({ type: 'done' })
    expect(events.filter((e) => e.type === 'done')).toHaveLength(1)
  })

  it('сбой воркера превращается в ошибку и завершение', () => {
    start()
    worker.fail(new Error('воркер упал'))
    expect(events.map((e) => e.type)).toEqual(['error', 'done'])
  })

  it('ошибка разбора кода не создаёт воркер', () => {
    runCode('const x = (', 'typescript', (e) => events.push(e), { spawnWorker })
    expect(workers).toHaveLength(0)
  })

  it('ошибка разбора кода сообщается и завершает запуск', () => {
    runCode('const x = (', 'typescript', (e) => events.push(e), { spawnWorker })
    expect(events.map((e) => e.type)).toEqual(['error', 'done'])
  })

  it('каждый запуск создаёт новый воркер', () => {
    start()
    start()
    expect(workers).toHaveLength(2)
  })
})
```

- [ ] **Шаг 2: Убедиться, что тесты падают**

Запустить: `npx vitest run src/runner/runCode.test.ts`
Ожидается: FAIL, модули не найдены.

- [ ] **Шаг 3: Реализовать запуск и поддельный воркер**

`src/testing/fakeWorker.ts`:

```ts
import type { WorkerLike } from '../runner/runCode'
import type { RunEvent } from '../runner/types'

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
```

`src/runner/runCode.ts`:

```ts
import { transpile } from './transpile'
import type { Language, RunEvent } from './types'

export const RUN_TIMEOUT_MS = 5_000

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
```

- [ ] **Шаг 4: Убедиться, что тесты проходят**

Запустить: `npx vitest run src/runner/runCode.test.ts`
Ожидается: PASS, 17 тестов.

- [ ] **Шаг 5: Коммит**

```bash
git add src/runner/runCode.ts src/testing/fakeWorker.ts src/runner/runCode.test.ts
git commit -m "feat(runner): запуск в воркере с таймаутом и отменой"
```

---

### Задача 11: Проверка параметров и выпуск токена

**Файлы:**
- Создать: `src/token/validate.ts`, `src/token/createToken.ts`
- Тест: `src/token/validate.test.ts`, `src/token/createToken.test.ts`

**Интерфейсы:**
- Отдаёт из `validate.ts`:
  - `interface TokenParams { room: string; name: string }`
  - `type ValidationResult = { ok: true; value: TokenParams } | { ok: false; error: string }`
  - `validateTokenParams(input: { room?: string | null; name?: string | null }): ValidationResult`
  - `MAX_FIELD_LENGTH = 64`
- Отдаёт из `createToken.ts`:
  - `type Role = 'interviewer' | 'candidate'`
  - `interface LiveKitCredentials { apiKey: string; apiSecret: string }`
  - `makeIdentity(name: string): string`
  - `createToken(params: TokenParams & { role?: Role }, credentials: LiveKitCredentials): Promise<string>`

- [ ] **Шаг 1: Написать падающие тесты проверки параметров**

`src/token/validate.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { MAX_FIELD_LENGTH, validateTokenParams } from './validate'

describe('validateTokenParams', () => {
  it('принимает обычные значения', () => {
    expect(validateTokenParams({ room: 'interview-42', name: 'Михаил' })).toEqual({
      ok: true,
      value: { room: 'interview-42', name: 'Михаил' },
    })
  })

  it('обрезает пробелы по краям', () => {
    const result = validateTokenParams({ room: '  комната  ', name: ' Имя ' })
    expect(result).toEqual({ ok: true, value: { room: 'комната', name: 'Имя' } })
  })

  it('отклоняет отсутствующую комнату', () => {
    expect(validateTokenParams({ name: 'Михаил' })).toMatchObject({ ok: false })
  })

  it('отклоняет пустую комнату', () => {
    expect(validateTokenParams({ room: '   ', name: 'Михаил' })).toMatchObject({ ok: false })
  })

  it('отклоняет отсутствующее имя', () => {
    expect(validateTokenParams({ room: 'комната' })).toMatchObject({ ok: false })
  })

  it('сообщение об ошибке на русском и называет поле', () => {
    const result = validateTokenParams({ room: '', name: 'Михаил' })
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('комнат') })
  })

  it('отклоняет слишком длинное значение', () => {
    const long = 'а'.repeat(MAX_FIELD_LENGTH + 1)
    expect(validateTokenParams({ room: long, name: 'Михаил' })).toMatchObject({ ok: false })
  })

  it('принимает значение ровно предельной длины', () => {
    const exact = 'а'.repeat(MAX_FIELD_LENGTH)
    expect(validateTokenParams({ room: exact, name: 'Михаил' })).toMatchObject({ ok: true })
  })

  it('отклоняет управляющие и служебные символы', () => {
    expect(validateTokenParams({ room: 'ком/ната', name: 'Михаил' })).toMatchObject({ ok: false })
    expect(validateTokenParams({ room: 'комната', name: '<script>' })).toMatchObject({ ok: false })
  })

  it('разрешает буквы, цифры, пробел, дефис и подчёркивание', () => {
    expect(validateTokenParams({ room: 'interview_42-b', name: 'Иван Петров' })).toMatchObject({
      ok: true,
    })
  })

  it('отклоняет null', () => {
    expect(validateTokenParams({ room: null, name: null })).toMatchObject({ ok: false })
  })
})
```

- [ ] **Шаг 2: Убедиться, что тесты падают**

Запустить: `npx vitest run src/token/validate.test.ts`
Ожидается: FAIL, модуль не найден.

- [ ] **Шаг 3: Реализовать проверку**

`src/token/validate.ts`:

```ts
export const MAX_FIELD_LENGTH = 64

const ALLOWED = /^[\p{L}\p{N} _-]+$/u

export interface TokenParams {
  room: string
  name: string
}

export type ValidationResult =
  | { ok: true; value: TokenParams }
  | { ok: false; error: string }

function checkField(value: string | null | undefined, label: string): string | null {
  const trimmed = (value ?? '').trim()
  if (trimmed.length === 0) return `Не указано поле «${label}»`
  if (trimmed.length > MAX_FIELD_LENGTH) {
    return `Поле «${label}» длиннее ${MAX_FIELD_LENGTH} символов`
  }
  if (!ALLOWED.test(trimmed)) {
    return `Поле «${label}» содержит недопустимые символы`
  }
  return null
}

export function validateTokenParams(input: {
  room?: string | null
  name?: string | null
}): ValidationResult {
  const roomError = checkField(input.room, 'название комнаты')
  if (roomError) return { ok: false, error: roomError }
  const nameError = checkField(input.name, 'имя участника')
  if (nameError) return { ok: false, error: nameError }
  return {
    ok: true,
    value: { room: (input.room as string).trim(), name: (input.name as string).trim() },
  }
}
```

- [ ] **Шаг 4: Написать падающие тесты выпуска токена**

`src/token/createToken.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { createToken, makeIdentity } from './createToken'

const credentials = { apiKey: 'ключ', apiSecret: 'секрет-достаточной-длины-1234567890' }

function payloadOf(jwt: string): Record<string, any> {
  return JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString('utf8'))
}

describe('makeIdentity', () => {
  it('начинается с имени участника', () => {
    expect(makeIdentity('Михаил').startsWith('Михаил#')).toBe(true)
  })

  it('различается при одинаковых именах', () => {
    expect(makeIdentity('Михаил')).not.toBe(makeIdentity('Михаил'))
  })
})

describe('createToken', () => {
  it('выдаёт трёхчастный JWT', async () => {
    const token = await createToken({ room: 'interview-42', name: 'Михаил' }, credentials)
    expect(token.split('.')).toHaveLength(3)
  })

  it('разрешает вход именно в запрошенную комнату', async () => {
    const payload = payloadOf(await createToken({ room: 'interview-42', name: 'Михаил' }, credentials))
    expect(payload.video.room).toBe('interview-42')
    expect(payload.video.roomJoin).toBe(true)
  })

  it('разрешает публикацию медиа', async () => {
    const payload = payloadOf(await createToken({ room: 'к', name: 'Михаил' }, credentials))
    expect(payload.video.canPublish).toBe(true)
    expect(payload.video.canSubscribe).toBe(true)
  })

  it('разрешает отправку данных: без этого не работает синхронизация', async () => {
    const payload = payloadOf(await createToken({ room: 'к', name: 'Михаил' }, credentials))
    expect(payload.video.canPublishData).toBe(true)
  })

  it('по умолчанию выдаёт роль собеседующего', async () => {
    const payload = payloadOf(await createToken({ room: 'к', name: 'Михаил' }, credentials))
    expect(JSON.parse(payload.metadata)).toEqual({ role: 'interviewer' })
  })

  it('уважает переданную роль', async () => {
    const payload = payloadOf(
      await createToken({ room: 'к', name: 'Аня', role: 'candidate' }, credentials),
    )
    expect(JSON.parse(payload.metadata)).toEqual({ role: 'candidate' })
  })

  it('кладёт отображаемое имя отдельно от идентификатора', async () => {
    const payload = payloadOf(await createToken({ room: 'к', name: 'Михаил' }, credentials))
    expect(payload.name).toBe('Михаил')
    expect(payload.sub).not.toBe('Михаил')
    expect(payload.sub.startsWith('Михаил#')).toBe(true)
  })

  it('два участника с одинаковым именем получают разные идентификаторы', async () => {
    const first = payloadOf(await createToken({ room: 'к', name: 'Михаил' }, credentials))
    const second = payloadOf(await createToken({ room: 'к', name: 'Михаил' }, credentials))
    expect(first.sub).not.toBe(second.sub)
  })

  it('токен ограничен по времени', async () => {
    const payload = payloadOf(await createToken({ room: 'к', name: 'Михаил' }, credentials))
    expect(payload.exp).toBeGreaterThan(Math.floor(Date.now() / 1000))
  })
})
```

- [ ] **Шаг 5: Убедиться, что тесты падают**

Запустить: `npx vitest run src/token/createToken.test.ts`
Ожидается: FAIL, модуль не найден.

- [ ] **Шаг 6: Реализовать выпуск токена**

`src/token/createToken.ts`:

```ts
import { AccessToken } from 'livekit-server-sdk'
import type { TokenParams } from './validate'

export type Role = 'interviewer' | 'candidate'

export interface LiveKitCredentials {
  apiKey: string
  apiSecret: string
}

const TOKEN_TTL = '4h'

/**
 * LiveKit разрывает предыдущее соединение при совпадении identity, поэтому к
 * имени добавляется случайный суффикс: два Михаила в одной комнате не выбивают
 * друг друга.
 */
export function makeIdentity(name: string): string {
  const suffix = crypto.getRandomValues(new Uint8Array(3))
  const hex = [...suffix].map((b) => b.toString(16).padStart(2, '0')).join('')
  return `${name}#${hex}`
}

export async function createToken(
  params: TokenParams & { role?: Role },
  credentials: LiveKitCredentials,
): Promise<string> {
  const token = new AccessToken(credentials.apiKey, credentials.apiSecret, {
    identity: makeIdentity(params.name),
    name: params.name,
    metadata: JSON.stringify({ role: params.role ?? 'interviewer' }),
    ttl: TOKEN_TTL,
  })
  token.addGrant({
    roomJoin: true,
    room: params.room,
    canPublish: true,
    canSubscribe: true,
    // Без этого права не поедет синхронизация текста.
    canPublishData: true,
  })
  return token.toJwt()
}
```

- [ ] **Шаг 7: Убедиться, что тесты проходят**

Запустить: `npx vitest run src/token/`
Ожидается: PASS, 22 теста.

- [ ] **Шаг 8: Коммит**

```bash
git add src/token/validate.ts src/token/createToken.ts src/token/*.test.ts
git commit -m "feat(token): проверка параметров и выпуск токена LiveKit"
```

---

### Задача 12: Эндпоинт токена в dev-сервере

**Файлы:**
- Создать: `src/token/handleTokenRequest.ts`, `src/token/vitePlugin.ts`
- Изменить: `vite.config.ts`
- Тест: `src/token/handleTokenRequest.test.ts`

**Интерфейсы:**
- Потребляет: `validateTokenParams` из `./validate`, `createToken` и
  `LiveKitCredentials` из `./createToken`.
- Отдаёт:
  - `interface TokenResponse { status: number; body: Record<string, unknown> }`
  - `handleTokenRequest(query: URLSearchParams, credentials: Partial<LiveKitCredentials>): Promise<TokenResponse>`
  - `tokenPlugin(credentials: Partial<LiveKitCredentials>): Plugin`

- [ ] **Шаг 1: Написать падающие тесты**

`src/token/handleTokenRequest.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { handleTokenRequest } from './handleTokenRequest'

const credentials = { apiKey: 'ключ', apiSecret: 'секрет-достаточной-длины-1234567890' }
const query = (search: string) => new URLSearchParams(search)

describe('handleTokenRequest', () => {
  it('на корректный запрос отдаёт токен', async () => {
    const response = await handleTokenRequest(query('room=к&name=Михаил'), credentials)
    expect(response.status).toBe(200)
    expect(typeof response.body.token).toBe('string')
  })

  it('на пустые параметры отвечает 400', async () => {
    const response = await handleTokenRequest(query(''), credentials)
    expect(response.status).toBe(400)
  })

  it('в ответе с ошибкой объясняет причину', async () => {
    const response = await handleTokenRequest(query('room=&name=Михаил'), credentials)
    expect(response.body.error).toContain('комнат')
  })

  it('без ключей сервера отвечает 500', async () => {
    const response = await handleTokenRequest(query('room=к&name=Михаил'), {})
    expect(response.status).toBe(500)
  })

  it('сообщение о ненастроенном сервере называет переменные окружения', async () => {
    const response = await handleTokenRequest(query('room=к&name=Михаил'), {})
    expect(String(response.body.error)).toContain('LIVEKIT_API_KEY')
  })

  it('проверяет параметры до обращения к ключам', async () => {
    const response = await handleTokenRequest(query('room=&name='), {})
    expect(response.status).toBe(400)
  })

  it('не возвращает секрет в ответе', async () => {
    const response = await handleTokenRequest(query('room=к&name=Михаил'), credentials)
    expect(JSON.stringify(response.body)).not.toContain(credentials.apiSecret)
  })
})
```

- [ ] **Шаг 2: Убедиться, что тесты падают**

Запустить: `npx vitest run src/token/handleTokenRequest.test.ts`
Ожидается: FAIL, модуль не найден.

- [ ] **Шаг 3: Реализовать обработчик и плагин**

`src/token/handleTokenRequest.ts`:

```ts
import { createToken, type LiveKitCredentials } from './createToken'
import { validateTokenParams } from './validate'

export interface TokenResponse {
  status: number
  body: Record<string, unknown>
}

export async function handleTokenRequest(
  query: URLSearchParams,
  credentials: Partial<LiveKitCredentials>,
): Promise<TokenResponse> {
  const params = validateTokenParams({
    room: query.get('room'),
    name: query.get('name'),
  })
  if (!params.ok) return { status: 400, body: { error: params.error } }

  const { apiKey, apiSecret } = credentials
  if (!apiKey || !apiSecret) {
    return {
      status: 500,
      body: { error: 'Сервер не настроен: задайте LIVEKIT_API_KEY и LIVEKIT_API_SECRET в .env' },
    }
  }

  try {
    return { status: 200, body: { token: await createToken(params.value, { apiKey, apiSecret }) } }
  } catch (error) {
    console.error('не удалось выпустить токен', error)
    return { status: 500, body: { error: 'Не удалось выпустить токен' } }
  }
}
```

`src/token/vitePlugin.ts`:

```ts
import type { Plugin } from 'vite'
import type { LiveKitCredentials } from './createToken'
import { handleTokenRequest } from './handleTokenRequest'

export function tokenPlugin(credentials: Partial<LiveKitCredentials>): Plugin {
  return {
    name: 'interview-token',
    configureServer(server) {
      server.middlewares.use('/api/token', (req, res) => {
        const url = new URL(req.url ?? '/', 'http://localhost')
        void handleTokenRequest(url.searchParams, credentials).then(({ status, body }) => {
          res.statusCode = status
          res.setHeader('content-type', 'application/json; charset=utf-8')
          res.end(JSON.stringify(body))
        })
      })
    },
  }
}
```

- [ ] **Шаг 4: Подключить плагин в `vite.config.ts`**

```ts
import { defineConfig } from 'vitest/config'
import { loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import { tokenPlugin } from './src/token/vitePlugin'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [
      react(),
      tokenPlugin({ apiKey: env.LIVEKIT_API_KEY, apiSecret: env.LIVEKIT_API_SECRET }),
    ],
    test: {
      environment: 'node',
      setupFiles: ['./src/testSetup.ts'],
      include: ['src/**/*.test.{ts,tsx}'],
    },
  }
})
```

Если `npm run typecheck` ругается на импорт из `src/` в конфиге, добавить
`"src/token/**/*"` в `include` файла `tsconfig.node.json`.

- [ ] **Шаг 5: Убедиться, что тесты проходят**

Запустить: `npx vitest run src/token/handleTokenRequest.test.ts`
Ожидается: PASS, 7 тестов.

- [ ] **Шаг 6: Проверить эндпоинт вручную**

```bash
npm run dev
curl 'http://localhost:5173/api/token?room=interview-42&name=Михаил'
```

Ожидается: JSON с полем `token`, если `.env` заполнен, иначе понятная ошибка
про незаданные переменные окружения.

- [ ] **Шаг 7: Коммит**

```bash
git add src/token/handleTokenRequest.ts src/token/vitePlugin.ts src/token/handleTokenRequest.test.ts vite.config.ts
git commit -m "feat(token): эндпоинт выдачи токена в dev-сервере Vite"
```

---

### Задача 13: Запрос токена с клиента

**Файлы:**
- Создать: `src/livekit/fetchToken.ts`
- Тест: `src/livekit/fetchToken.test.ts`

**Интерфейсы:**
- Отдаёт: `fetchToken(room: string, name: string): Promise<string>`

- [ ] **Шаг 1: Написать падающие тесты**

`src/livekit/fetchToken.test.ts`:

```ts
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchToken } from './fetchToken'

function stubFetch(response: { ok: boolean; status?: number; body: unknown }) {
  const spy = vi.fn(async () => ({
    ok: response.ok,
    status: response.status ?? (response.ok ? 200 : 400),
    json: async () => response.body,
  }))
  vi.stubGlobal('fetch', spy)
  return spy
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('fetchToken', () => {
  it('возвращает токен из ответа', async () => {
    stubFetch({ ok: true, body: { token: 'jwt-строка' } })
    await expect(fetchToken('к', 'Михаил')).resolves.toBe('jwt-строка')
  })

  it('передаёт комнату и имя в параметрах запроса', async () => {
    const spy = stubFetch({ ok: true, body: { token: 'jwt' } })
    await fetchToken('interview 42', 'Иван Петров')
    const url = String(spy.mock.calls[0][0])
    expect(url).toContain('room=interview+42')
    expect(url).toContain(encodeURIComponent('Иван').replace(/%20/g, '+'))
  })

  it('передаёт наружу сообщение об ошибке сервера', async () => {
    stubFetch({ ok: false, status: 400, body: { error: 'Не указано поле «имя участника»' } })
    await expect(fetchToken('к', '')).rejects.toThrow('Не указано поле «имя участника»')
  })

  it('на ответ без объяснения даёт общее сообщение', async () => {
    stubFetch({ ok: false, status: 500, body: {} })
    await expect(fetchToken('к', 'Михаил')).rejects.toThrow(/Не удалось получить токен/)
  })

  it('на успешный ответ без токена сообщает об ошибке', async () => {
    stubFetch({ ok: true, body: {} })
    await expect(fetchToken('к', 'Михаил')).rejects.toThrow(/Не удалось получить токен/)
  })

  it('оборачивает сетевой сбой в понятную ошибку', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('нет сети') }))
    await expect(fetchToken('к', 'Михаил')).rejects.toThrow(/Сервер токенов недоступен/)
  })
})
```

- [ ] **Шаг 2: Убедиться, что тесты падают**

Запустить: `npx vitest run src/livekit/fetchToken.test.ts`
Ожидается: FAIL, модуль не найден.

- [ ] **Шаг 3: Реализовать запрос**

`src/livekit/fetchToken.ts`:

```ts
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
```

- [ ] **Шаг 4: Убедиться, что тесты проходят**

Запустить: `npx vitest run src/livekit/fetchToken.test.ts`
Ожидается: PASS, 6 тестов.

- [ ] **Шаг 5: Коммит**

```bash
git add src/livekit/fetchToken.ts src/livekit/fetchToken.test.ts
git commit -m "feat(livekit): клиентский запрос токена"
```

---

### Задача 14: Редактор, привязанный к документу Yjs

**Файлы:**
- Создать: `src/editor/languages.ts`, `src/editor/CollabEditor.tsx`
- Тест: `src/editor/languages.test.ts`, `src/editor/CollabEditor.test.tsx`

**Интерфейсы:**
- Потребляет: `Language` из `../runner/types`.
- Отдаёт из `languages.ts`:
  - `LANGUAGES: Language[]`, `LANGUAGE_LABELS: Record<Language, string>`
  - `isLanguage(value: string): value is Language`
  - `languageExtension(language: Language): Extension`
- Отдаёт из `CollabEditor.tsx`: компонент `CollabEditor` с пропсами
  `{ doc: Y.Doc; awareness: Awareness; language: Language; onViewReady?: (view: EditorView) => void }`

Текст живёт в общем типе `doc.getText('code')` — это же имя использует раннер,
когда забирает код на выполнение.

- [ ] **Шаг 1: Написать падающие тесты языков**

`src/editor/languages.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { LANGUAGES, LANGUAGE_LABELS, isLanguage, languageExtension } from './languages'

describe('языки', () => {
  it('поддерживает ровно JavaScript и TypeScript', () => {
    expect(LANGUAGES).toEqual(['javascript', 'typescript'])
  })

  it('у каждого языка есть подпись для интерфейса', () => {
    expect(LANGUAGE_LABELS.javascript).toBe('JavaScript')
    expect(LANGUAGE_LABELS.typescript).toBe('TypeScript')
  })

  it('распознаёт известный язык', () => {
    expect(isLanguage('typescript')).toBe(true)
  })

  it('отвергает неизвестный язык', () => {
    expect(isLanguage('python')).toBe(false)
  })

  it('отдаёт расширение CodeMirror для каждого языка', () => {
    expect(languageExtension('javascript')).toBeDefined()
    expect(languageExtension('typescript')).toBeDefined()
  })
})
```

- [ ] **Шаг 2: Написать падающие тесты редактора**

`src/editor/CollabEditor.test.tsx`:

```tsx
// @vitest-environment jsdom
import { render, cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { Awareness } from 'y-protocols/awareness'
import type { EditorView } from '@codemirror/view'
import { CollabEditor } from './CollabEditor'

afterEach(cleanup)

function mount(doc: Y.Doc, language: 'javascript' | 'typescript' = 'javascript') {
  let view: EditorView | undefined
  const awareness = new Awareness(doc)
  const utils = render(
    <CollabEditor
      doc={doc}
      awareness={awareness}
      language={language}
      onViewReady={(v) => {
        view = v
      }}
    />,
  )
  return { view: view as EditorView, awareness, ...utils }
}

describe('CollabEditor', () => {
  it('показывает текст, уже лежащий в документе', () => {
    const doc = new Y.Doc()
    doc.getText('code').insert(0, 'const x = 1')
    const { view } = mount(doc)
    expect(view.state.doc.toString()).toBe('const x = 1')
  })

  it('показывает пустой документ', () => {
    const { view } = mount(new Y.Doc())
    expect(view.state.doc.toString()).toBe('')
  })

  it('отражает правку, пришедшую в документ извне', () => {
    const doc = new Y.Doc()
    const { view } = mount(doc)
    doc.getText('code').insert(0, 'извне')
    expect(view.state.doc.toString()).toBe('извне')
  })

  it('переносит правку из редактора в документ', () => {
    const doc = new Y.Doc()
    const { view } = mount(doc)
    view.dispatch({ changes: { from: 0, insert: 'напечатано' } })
    expect(doc.getText('code').toString()).toBe('напечатано')
  })

  it('при смене языка сохраняет текст', () => {
    const doc = new Y.Doc()
    doc.getText('code').insert(0, 'const x: number = 1')
    const { rerender, view } = mount(doc, 'javascript')
    expect(view.state.doc.toString()).toBe('const x: number = 1')

    rerender(
      <CollabEditor doc={doc} awareness={new Awareness(doc)} language="typescript" />,
    )
    expect(doc.getText('code').toString()).toBe('const x: number = 1')
  })

  it('размонтирование проходит без ошибок', () => {
    const doc = new Y.Doc()
    const { unmount } = mount(doc)
    expect(() => unmount()).not.toThrow()
  })
})
```

- [ ] **Шаг 3: Убедиться, что тесты падают**

Запустить: `npx vitest run src/editor/`
Ожидается: FAIL, модули не найдены.

- [ ] **Шаг 4: Реализовать модули**

`src/editor/languages.ts`:

```ts
import { javascript } from '@codemirror/lang-javascript'
import type { Extension } from '@codemirror/state'
import type { Language } from '../runner/types'

export const LANGUAGES: Language[] = ['javascript', 'typescript']

export const LANGUAGE_LABELS: Record<Language, string> = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
}

export function isLanguage(value: string): value is Language {
  return (LANGUAGES as string[]).includes(value)
}

export function languageExtension(language: Language): Extension {
  return javascript({ typescript: language === 'typescript' })
}
```

`src/editor/CollabEditor.tsx`:

```tsx
import { useEffect, useRef } from 'react'
import { basicSetup } from 'codemirror'
import { EditorState } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { yCollab } from 'y-codemirror.next'
import type * as Y from 'yjs'
import type { Awareness } from 'y-protocols/awareness'
import type { Language } from '../runner/types'
import { languageExtension } from './languages'

export interface CollabEditorProps {
  doc: Y.Doc
  awareness: Awareness
  language: Language
  onViewReady?: (view: EditorView) => void
}

export function CollabEditor({ doc, awareness, language, onViewReady }: CollabEditorProps) {
  const host = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (host.current === null) return
    const text = doc.getText('code')
    const view = new EditorView({
      parent: host.current,
      state: EditorState.create({
        doc: text.toString(),
        extensions: [basicSetup, languageExtension(language), yCollab(text, awareness)],
      }),
    })
    onViewReady?.(view)
    return () => view.destroy()
    // onViewReady намеренно не в зависимостях: пересоздавать редактор нужно
    // только при смене документа, awareness или языка.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, awareness, language])

  return <div className="editor" ref={host} />
}
```

- [ ] **Шаг 5: Убедиться, что тесты проходят**

Запустить: `npx vitest run src/editor/`
Ожидается: PASS, 11 тестов.

Если jsdom спотыкается на измерении размеров CodeMirror, проверять состояние
только через `view.state.doc.toString()` (как в тестах выше) и не обращаться к
отрисованному DOM.

- [ ] **Шаг 6: Коммит**

```bash
git add src/editor/
git commit -m "feat(editor): CodeMirror, привязанный к общему документу"
```

---

### Задача 15: Экран входа

**Файлы:**
- Создать: `src/ui/JoinScreen.tsx`
- Тест: `src/ui/JoinScreen.test.tsx`

**Интерфейсы:**
- Отдаёт: компонент `JoinScreen` с пропсами
  `{ onJoin: (room: string, name: string) => void; error?: string | null; busy?: boolean }`

- [ ] **Шаг 1: Написать падающие тесты**

`src/ui/JoinScreen.test.tsx`:

```tsx
// @vitest-environment jsdom
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { JoinScreen } from './JoinScreen'

afterEach(cleanup)

describe('JoinScreen', () => {
  it('кнопка входа заблокирована при пустых полях', () => {
    render(<JoinScreen onJoin={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Войти' })).toBeDisabled()
  })

  it('кнопка разблокируется после заполнения полей', async () => {
    render(<JoinScreen onJoin={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('Комната'), 'interview-42')
    await userEvent.type(screen.getByLabelText('Ваше имя'), 'Михаил')
    expect(screen.getByRole('button', { name: 'Войти' })).toBeEnabled()
  })

  it('передаёт введённые значения наружу', async () => {
    const onJoin = vi.fn()
    render(<JoinScreen onJoin={onJoin} />)
    await userEvent.type(screen.getByLabelText('Комната'), 'interview-42')
    await userEvent.type(screen.getByLabelText('Ваше имя'), 'Михаил')
    await userEvent.click(screen.getByRole('button', { name: 'Войти' }))
    expect(onJoin).toHaveBeenCalledWith('interview-42', 'Михаил')
  })

  it('обрезает пробелы по краям', async () => {
    const onJoin = vi.fn()
    render(<JoinScreen onJoin={onJoin} />)
    await userEvent.type(screen.getByLabelText('Комната'), '  комната  ')
    await userEvent.type(screen.getByLabelText('Ваше имя'), ' Михаил ')
    await userEvent.click(screen.getByRole('button', { name: 'Войти' }))
    expect(onJoin).toHaveBeenCalledWith('комната', 'Михаил')
  })

  it('поле с одними пробелами не разблокирует кнопку', async () => {
    render(<JoinScreen onJoin={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('Комната'), '   ')
    await userEvent.type(screen.getByLabelText('Ваше имя'), 'Михаил')
    expect(screen.getByRole('button', { name: 'Войти' })).toBeDisabled()
  })

  it('показывает ошибку', () => {
    render(<JoinScreen onJoin={vi.fn()} error="Сервер токенов недоступен" />)
    expect(screen.getByRole('alert')).toHaveTextContent('Сервер токенов недоступен')
  })

  it('без ошибки ничего не показывает', () => {
    render(<JoinScreen onJoin={vi.fn()} />)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('во время подключения кнопка заблокирована и меняет подпись', async () => {
    render(<JoinScreen onJoin={vi.fn()} busy />)
    expect(screen.getByRole('button', { name: 'Подключение…' })).toBeDisabled()
  })

  it('отправляет форму по нажатию Enter', async () => {
    const onJoin = vi.fn()
    render(<JoinScreen onJoin={onJoin} />)
    await userEvent.type(screen.getByLabelText('Комната'), 'к')
    await userEvent.type(screen.getByLabelText('Ваше имя'), 'Михаил{Enter}')
    expect(onJoin).toHaveBeenCalledWith('к', 'Михаил')
  })
})
```

- [ ] **Шаг 2: Убедиться, что тесты падают**

Запустить: `npx vitest run src/ui/JoinScreen.test.tsx`
Ожидается: FAIL, модуль не найден.

- [ ] **Шаг 3: Реализовать экран**

`src/ui/JoinScreen.tsx`:

```tsx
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
```

- [ ] **Шаг 4: Убедиться, что тесты проходят**

Запустить: `npx vitest run src/ui/JoinScreen.test.tsx`
Ожидается: PASS, 9 тестов.

- [ ] **Шаг 5: Коммит**

```bash
git add src/ui/JoinScreen.tsx src/ui/JoinScreen.test.tsx
git commit -m "feat(ui): экран входа в комнату"
```

---

### Задача 16: Панель вывода и верхняя панель

**Файлы:**
- Создать: `src/ui/OutputPanel.tsx`, `src/ui/Toolbar.tsx`
- Тест: `src/ui/OutputPanel.test.tsx`, `src/ui/Toolbar.test.tsx`

**Интерфейсы:**
- Потребляет: `RunEvent`, `Language` из `../runner/types`; `LANGUAGES`,
  `LANGUAGE_LABELS`, `isLanguage` из `../editor/languages`.
- Отдаёт:
  - `OutputPanel` с пропсами `{ events: RunEvent[]; running: boolean }`
  - `Toolbar` с пропсами
    `{ room: string; language: Language; onLanguageChange: (l: Language) => void; running: boolean; onRun: () => void; onStop: () => void }`

- [ ] **Шаг 1: Написать падающие тесты панели вывода**

`src/ui/OutputPanel.test.tsx`:

```tsx
// @vitest-environment jsdom
import { render, screen, cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { RunEvent } from '../runner/types'
import { OutputPanel } from './OutputPanel'

afterEach(cleanup)

const log = (text: string): RunEvent => ({ type: 'log', level: 'log', text })

describe('OutputPanel', () => {
  it('без событий подсказывает, что делать', () => {
    render(<OutputPanel events={[]} running={false} />)
    expect(screen.getByText(/Запустите код/)).toBeInTheDocument()
  })

  it('показывает строки вывода по порядку', () => {
    render(<OutputPanel events={[log('первая'), log('вторая')]} running={false} />)
    const rows = screen.getAllByRole('listitem')
    expect(rows.map((r) => r.textContent)).toEqual(['первая', 'вторая'])
  })

  it('помечает вывод об ошибке', () => {
    const events: RunEvent[] = [{ type: 'log', level: 'error', text: 'плохо' }]
    render(<OutputPanel events={events} running={false} />)
    expect(screen.getByText('плохо')).toHaveClass('level-error')
  })

  it('показывает исключение с сообщением', () => {
    const events: RunEvent[] = [{ type: 'error', message: 'Error: сломалось' }]
    render(<OutputPanel events={events} running={false} />)
    expect(screen.getByText('Error: сломалось')).toBeInTheDocument()
  })

  it('показывает стек исключения, если он есть', () => {
    const events: RunEvent[] = [{ type: 'error', message: 'Error: ой', stack: 'строка стека' }]
    render(<OutputPanel events={events} running={false} />)
    expect(screen.getByText(/строка стека/)).toBeInTheDocument()
  })

  it('объясняет превышение лимита времени', () => {
    render(<OutputPanel events={[{ type: 'timeout' }]} running={false} />)
    expect(screen.getByText(/Превышен лимит времени/)).toBeInTheDocument()
  })

  it('во время выполнения показывает индикатор', () => {
    render(<OutputPanel events={[]} running />)
    expect(screen.getByText('Выполняется…')).toBeInTheDocument()
  })

  it('после завершения индикатор пропадает', () => {
    render(<OutputPanel events={[log('готово')]} running={false} />)
    expect(screen.queryByText('Выполняется…')).toBeNull()
  })
})
```

- [ ] **Шаг 2: Написать падающие тесты верхней панели**

`src/ui/Toolbar.test.tsx`:

```tsx
// @vitest-environment jsdom
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Toolbar } from './Toolbar'

afterEach(cleanup)

const props = {
  room: 'interview-42',
  language: 'javascript' as const,
  onLanguageChange: vi.fn(),
  running: false,
  onRun: vi.fn(),
  onStop: vi.fn(),
}

describe('Toolbar', () => {
  it('показывает название комнаты', () => {
    render(<Toolbar {...props} />)
    expect(screen.getByText(/interview-42/)).toBeInTheDocument()
  })

  it('предлагает оба языка', () => {
    render(<Toolbar {...props} />)
    const options = screen.getAllByRole('option').map((o) => o.textContent)
    expect(options).toEqual(['JavaScript', 'TypeScript'])
  })

  it('сообщает о смене языка', async () => {
    const onLanguageChange = vi.fn()
    render(<Toolbar {...props} onLanguageChange={onLanguageChange} />)
    await userEvent.selectOptions(screen.getByLabelText('Язык'), 'typescript')
    expect(onLanguageChange).toHaveBeenCalledWith('typescript')
  })

  it('запускает код по нажатию кнопки', async () => {
    const onRun = vi.fn()
    render(<Toolbar {...props} onRun={onRun} />)
    await userEvent.click(screen.getByRole('button', { name: 'Запустить' }))
    expect(onRun).toHaveBeenCalled()
  })

  it('во время выполнения предлагает остановку', () => {
    render(<Toolbar {...props} running />)
    expect(screen.getByRole('button', { name: 'Остановить' })).toBeInTheDocument()
  })

  it('останавливает выполнение по нажатию', async () => {
    const onStop = vi.fn()
    render(<Toolbar {...props} running onStop={onStop} />)
    await userEvent.click(screen.getByRole('button', { name: 'Остановить' }))
    expect(onStop).toHaveBeenCalled()
  })

  it('во время выполнения не даёт менять язык', () => {
    render(<Toolbar {...props} running />)
    expect(screen.getByLabelText('Язык')).toBeDisabled()
  })
})
```

- [ ] **Шаг 3: Убедиться, что тесты падают**

Запустить: `npx vitest run src/ui/`
Ожидается: FAIL для двух новых файлов.

- [ ] **Шаг 4: Реализовать компоненты**

`src/ui/OutputPanel.tsx`:

```tsx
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
```

`src/ui/Toolbar.tsx`:

```tsx
import { LANGUAGES, LANGUAGE_LABELS, isLanguage } from '../editor/languages'
import type { Language } from '../runner/types'

export interface ToolbarProps {
  room: string
  language: Language
  onLanguageChange: (language: Language) => void
  running: boolean
  onRun: () => void
  onStop: () => void
}

export function Toolbar({
  room,
  language,
  onLanguageChange,
  running,
  onRun,
  onStop,
}: ToolbarProps) {
  return (
    <header className="toolbar">
      <span className="room">Комната: {room}</span>
      <label>
        Язык
        <select
          value={language}
          disabled={running}
          onChange={(e) => {
            if (isLanguage(e.target.value)) onLanguageChange(e.target.value)
          }}
        >
          {LANGUAGES.map((item) => (
            <option key={item} value={item}>
              {LANGUAGE_LABELS[item]}
            </option>
          ))}
        </select>
      </label>
      <button type="button" onClick={running ? onStop : onRun}>
        {running ? 'Остановить' : 'Запустить'}
      </button>
    </header>
  )
}
```

- [ ] **Шаг 5: Убедиться, что тесты проходят**

Запустить: `npx vitest run src/ui/`
Ожидается: PASS, 24 теста (включая экран входа).

- [ ] **Шаг 6: Коммит**

```bash
git add src/ui/OutputPanel.tsx src/ui/Toolbar.tsx src/ui/OutputPanel.test.tsx src/ui/Toolbar.test.tsx
git commit -m "feat(ui): панель вывода и верхняя панель"
```

---

### Задача 17: Сборка рабочего экрана

**Файлы:**
- Создать: `src/ui/Workspace.tsx`, `src/styles.css`
- Изменить: `src/App.tsx`, `src/main.tsx`, `index.html`
- Тест: `src/App.test.tsx`

**Интерфейсы:**
- Потребляет: `JoinScreen`, `Toolbar`, `OutputPanel`, `CollabEditor`,
  `LiveKitYjsProvider`, `LiveKitTransport`, `runCode`, `fetchToken`.
- Отдаёт: `Workspace` с пропсом `{ room: string }`; компонент `App` по умолчанию.

- [ ] **Шаг 1: Написать падающие тесты приложения**

`src/App.test.tsx`:

```tsx
// @vitest-environment jsdom
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('./livekit/fetchToken', () => ({ fetchToken: vi.fn() }))
vi.mock('./ui/Workspace', () => ({
  Workspace: ({ room }: { room: string }) => <div>рабочий экран {room}</div>,
}))
vi.mock('@livekit/components-react', () => ({
  LiveKitRoom: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

import { fetchToken } from './livekit/fetchToken'
import App from './App'

afterEach(cleanup)

async function join() {
  await userEvent.type(screen.getByLabelText('Комната'), 'interview-42')
  await userEvent.type(screen.getByLabelText('Ваше имя'), 'Михаил')
  await userEvent.click(screen.getByRole('button', { name: 'Войти' }))
}

describe('App', () => {
  it('начинается с экрана входа', () => {
    render(<App />)
    expect(screen.getByRole('button', { name: 'Войти' })).toBeInTheDocument()
  })

  it('запрашивает токен для указанной комнаты и имени', async () => {
    vi.mocked(fetchToken).mockResolvedValue('jwt')
    render(<App />)
    await join()
    await waitFor(() => expect(fetchToken).toHaveBeenCalledWith('interview-42', 'Михаил'))
  })

  it('после получения токена показывает рабочий экран', async () => {
    vi.mocked(fetchToken).mockResolvedValue('jwt')
    render(<App />)
    await join()
    expect(await screen.findByText('рабочий экран interview-42')).toBeInTheDocument()
  })

  it('ошибку получения токена показывает на экране входа', async () => {
    vi.mocked(fetchToken).mockRejectedValue(new Error('Сервер токенов недоступен'))
    render(<App />)
    await join()
    expect(await screen.findByRole('alert')).toHaveTextContent('Сервер токенов недоступен')
  })

  it('после ошибки остаётся на экране входа', async () => {
    vi.mocked(fetchToken).mockRejectedValue(new Error('нет связи'))
    render(<App />)
    await join()
    await screen.findByRole('alert')
    expect(screen.getByRole('button', { name: 'Войти' })).toBeInTheDocument()
  })
})
```

- [ ] **Шаг 2: Убедиться, что тесты падают**

Запустить: `npx vitest run src/App.test.tsx`
Ожидается: FAIL, `./ui/Workspace` не найден.

- [ ] **Шаг 3: Реализовать рабочий экран**

`src/ui/Workspace.tsx`:

```tsx
import { useEffect, useMemo, useRef, useState } from 'react'
import * as Y from 'yjs'
import { Awareness } from 'y-protocols/awareness'
import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels'
import {
  ControlBar,
  GridLayout,
  ParticipantTile,
  useRoomContext,
  useTracks,
} from '@livekit/components-react'
import { RoomEvent, Track } from 'livekit-client'
import { CollabEditor } from '../editor/CollabEditor'
import { LiveKitTransport } from '../sync/liveKitTransport'
import { LiveKitYjsProvider } from '../sync/provider'
import { runCode, type RunHandle } from '../runner/runCode'
import type { Language, RunEvent } from '../runner/types'
import { OutputPanel } from './OutputPanel'
import { Toolbar } from './Toolbar'

const COLORS = ['#30bced', '#6eeb83', '#ffbc42', '#ecd444', '#ee6352']

export function Workspace({ room: roomName }: { room: string }) {
  const room = useRoomContext()
  const [language, setLanguage] = useState<Language>('javascript')
  const [events, setEvents] = useState<RunEvent[]>([])
  const [running, setRunning] = useState(false)
  const handle = useRef<RunHandle | null>(null)

  const { doc, awareness } = useMemo(() => {
    const created = new Y.Doc()
    return { doc: created, awareness: new Awareness(created) }
  }, [])

  useEffect(() => {
    const provider = new LiveKitYjsProvider(doc, awareness, new LiveKitTransport(room))
    awareness.setLocalStateField('user', {
      name: room.localParticipant.name ?? 'участник',
      color: COLORS[doc.clientID % COLORS.length],
    })

    // Комната может быть ещё не подключена в момент монтирования.
    if (room.state === 'connected') provider.connect()
    const onConnected = () => provider.connect()
    room.on(RoomEvent.Connected, onConnected)

    return () => {
      room.off(RoomEvent.Connected, onConnected)
      provider.destroy()
      awareness.destroy()
      doc.destroy()
    }
  }, [room, doc, awareness])

  const tracks = useTracks([Track.Source.Camera], { onlySubscribed: false })

  const run = () => {
    handle.current?.cancel()
    setEvents([])
    setRunning(true)
    handle.current = runCode(doc.getText('code').toString(), language, (event) => {
      if (event.type === 'done') setRunning(false)
      else setEvents((previous) => [...previous, event])
    })
  }

  const stop = () => {
    handle.current?.cancel()
    setRunning(false)
  }

  useEffect(() => () => handle.current?.cancel(), [])

  return (
    <div className="workspace">
      <Toolbar
        room={roomName}
        language={language}
        onLanguageChange={setLanguage}
        running={running}
        onRun={run}
        onStop={stop}
      />
      <PanelGroup direction="horizontal" className="panels">
        <Panel defaultSize={70} minSize={30}>
          <CollabEditor doc={doc} awareness={awareness} language={language} />
        </Panel>
        <PanelResizeHandle className="handle" />
        <Panel defaultSize={30} minSize={15} collapsible>
          <PanelGroup direction="vertical">
            <Panel defaultSize={45} minSize={15} collapsible>
              <GridLayout tracks={tracks}>
                <ParticipantTile />
              </GridLayout>
              <ControlBar variation="minimal" />
            </Panel>
            <PanelResizeHandle className="handle" />
            <Panel defaultSize={55} minSize={15} collapsible>
              <OutputPanel events={events} running={running} />
            </Panel>
          </PanelGroup>
        </Panel>
      </PanelGroup>
    </div>
  )
}
```

- [ ] **Шаг 4: Собрать приложение**

`src/App.tsx`:

```tsx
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
    setBusy(true)
    setError(null)
    fetchToken(room, name)
      .then((token) => setSession({ room, token }))
      .catch((cause: unknown) =>
        setError(cause instanceof Error ? cause.message : String(cause)),
      )
      .finally(() => setBusy(false))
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
    >
      <Workspace room={session.room} />
    </LiveKitRoom>
  )
}
```

`src/main.tsx`:

```tsx
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@livekit/components-styles'
import './styles.css'
import App from './App'

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
```

`src/styles.css`:

```css
* { box-sizing: border-box; }
body { margin: 0; font-family: system-ui, sans-serif; }
.room, .workspace { height: 100vh; display: flex; flex-direction: column; }
.panels { flex: 1; min-height: 0; }
.toolbar { display: flex; gap: 16px; align-items: center; padding: 8px 12px; border-bottom: 1px solid #ddd; }
.toolbar .room { font-weight: 600; }
.handle { background: #ddd; }
[data-panel-group-direction='horizontal'] > .handle { width: 4px; cursor: col-resize; }
[data-panel-group-direction='vertical'] > .handle { height: 4px; cursor: row-resize; }
.editor { height: 100%; overflow: auto; }
.editor .cm-editor { height: 100%; }
.output { height: 100%; overflow: auto; padding: 8px 12px; font-family: ui-monospace, monospace; font-size: 13px; }
.output h2 { font-size: 12px; text-transform: uppercase; color: #666; margin: 0 0 8px; }
.output ul { list-style: none; margin: 0; padding: 0; }
.output li { padding: 2px 0; white-space: pre-wrap; word-break: break-word; }
.output pre { margin: 4px 0 0; color: #888; font-size: 12px; }
.level-error { color: #c0392b; }
.level-warn { color: #b7791f; }
.hint { color: #888; }
.join { max-width: 320px; margin: 15vh auto; display: flex; flex-direction: column; gap: 12px; padding: 0 16px; }
.join label { display: flex; flex-direction: column; gap: 4px; font-size: 14px; }
.join input { padding: 8px; font-size: 15px; }
.join button { padding: 10px; font-size: 15px; cursor: pointer; }
.error { color: #c0392b; }
```

Убедиться, что `index.html` содержит `<div id="root"></div>` и подключает
`/src/main.tsx`, а `<title>` — `Собеседование`.

- [ ] **Шаг 5: Убедиться, что тесты проходят**

Запустить: `npx vitest run src/App.test.tsx`
Ожидается: PASS, 5 тестов.

- [ ] **Шаг 6: Проверить сборку и типы**

Запустить: `npm run typecheck && npm run build`
Ожидается: обе команды завершаются без ошибок.

- [ ] **Шаг 7: Коммит**

```bash
git add src/ui/Workspace.tsx src/App.tsx src/App.test.tsx src/main.tsx src/styles.css index.html
git commit -m "feat(ui): рабочий экран с редактором, видео и выводом"
```

---

### Задача 18: Роль участника из metadata

Спека требует, чтобы фронтенд читал роль с самого дня один — тогда ролевая
модель добавляется правкой одного эндпоинта, а не переделкой интерфейса.

**Файлы:**
- Создать: `src/livekit/role.ts`
- Изменить: `src/ui/Workspace.tsx`, `src/ui/Toolbar.tsx`, `src/ui/Toolbar.test.tsx`
- Тест: `src/livekit/role.test.ts`

**Интерфейсы:**
- Потребляет: `Role` из `../token/createToken`.
- Отдаёт:
  - `DEFAULT_ROLE: Role` — `'interviewer'`
  - `parseRole(metadata: string | undefined | null): Role`
  - `ROLE_LABELS: Record<Role, string>`
- `Toolbar` получает дополнительный проп `role: Role`.

- [ ] **Шаг 1: Написать падающие тесты**

`src/livekit/role.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { DEFAULT_ROLE, ROLE_LABELS, parseRole } from './role'

describe('parseRole', () => {
  it('читает роль собеседующего', () => {
    expect(parseRole(JSON.stringify({ role: 'interviewer' }))).toBe('interviewer')
  })

  it('читает роль кандидата', () => {
    expect(parseRole(JSON.stringify({ role: 'candidate' }))).toBe('candidate')
  })

  it('на пустых metadata отдаёт роль по умолчанию', () => {
    expect(parseRole(undefined)).toBe(DEFAULT_ROLE)
    expect(parseRole('')).toBe(DEFAULT_ROLE)
  })

  it('на битом JSON отдаёт роль по умолчанию', () => {
    expect(parseRole('{не json')).toBe(DEFAULT_ROLE)
  })

  it('на неизвестной роли отдаёт роль по умолчанию', () => {
    expect(parseRole(JSON.stringify({ role: 'админ' }))).toBe(DEFAULT_ROLE)
  })

  it('на metadata без поля роли отдаёт роль по умолчанию', () => {
    expect(parseRole(JSON.stringify({ другое: 1 }))).toBe(DEFAULT_ROLE)
  })

  it('у каждой роли есть подпись для интерфейса', () => {
    expect(ROLE_LABELS.interviewer).toBe('Собеседующий')
    expect(ROLE_LABELS.candidate).toBe('Кандидат')
  })
})
```

Добавить в `src/ui/Toolbar.test.tsx` (в объект `props` добавить
`role: 'interviewer' as const`):

```tsx
  it('показывает роль участника', () => {
    render(<Toolbar {...props} role="candidate" />)
    expect(screen.getByText('Кандидат')).toBeInTheDocument()
  })
```

- [ ] **Шаг 2: Убедиться, что тесты падают**

Запустить: `npx vitest run src/livekit/role.test.ts src/ui/Toolbar.test.tsx`
Ожидается: FAIL, модуль `./role` не найден.

- [ ] **Шаг 3: Реализовать разбор роли**

`src/livekit/role.ts`:

```ts
import type { Role } from '../token/createToken'

export const DEFAULT_ROLE: Role = 'interviewer'

export const ROLE_LABELS: Record<Role, string> = {
  interviewer: 'Собеседующий',
  candidate: 'Кандидат',
}

export function parseRole(metadata: string | undefined | null): Role {
  if (!metadata) return DEFAULT_ROLE
  try {
    const parsed = JSON.parse(metadata) as { role?: unknown }
    return parsed.role === 'candidate' || parsed.role === 'interviewer'
      ? parsed.role
      : DEFAULT_ROLE
  } catch {
    return DEFAULT_ROLE
  }
}
```

- [ ] **Шаг 4: Показать роль в верхней панели**

В `src/ui/Toolbar.tsx` добавить в `ToolbarProps` поле `role: Role` (импорт
`import type { Role } from '../token/createToken'`, `ROLE_LABELS` из
`../livekit/role`) и вывести рядом с названием комнаты:

```tsx
      <span className="role">{ROLE_LABELS[role]}</span>
```

В `src/ui/Workspace.tsx` прочитать роль из metadata локального участника и
передать в панель:

```tsx
  const role = parseRole(room.localParticipant.metadata)
```

```tsx
      <Toolbar
        room={roomName}
        role={role}
```

- [ ] **Шаг 5: Убедиться, что тесты проходят**

Запустить: `npx vitest run src/livekit/ src/ui/`
Ожидается: PASS, роль разбирается и отображается.

- [ ] **Шаг 6: Коммит**

```bash
git add src/livekit/role.ts src/livekit/role.test.ts src/ui/Toolbar.tsx src/ui/Toolbar.test.tsx src/ui/Workspace.tsx
git commit -m "feat(livekit): роль участника из metadata токена"
```

---

### Задача 19: Сквозная проверка и README

**Файлы:**
- Создать: `README.md`
- Тест: полный прогон `npm test`

- [ ] **Шаг 1: Прогнать весь набор тестов**

Запустить: `npm test`
Ожидается: PASS, все файлы, ноль падений.

- [ ] **Шаг 2: Подготовить окружение для ручной проверки**

```bash
cp .env.example .env
```

Заполнить `VITE_LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` из
проекта LiveKit Cloud, затем `npm run dev`.

- [ ] **Шаг 3: Пройти сценарии из раздела 9 спеки**

Открыть два окна браузера на `http://localhost:5173`, войти в одну комнату под
разными именами и проверить:

1. текст, набранный в первом окне, появляется во втором;
2. третье окно, открытое позже, подтягивает уже написанный текст целиком;
3. видны курсоры и выделения других участников;
4. слышно и видно собеседника;
5. `console.log("привет")` даёт вывод в панели;
6. `const x: number = 1; console.log(x)` при выбранном TypeScript выполняется;
7. `while (true) {}` через 5 секунд даёт сообщение о превышении лимита, вкладка
   остаётся отзывчивой;
8. вставка большого файла (более 12 КБ) целиком доезжает до второго окна;
9. кнопка «Остановить» прерывает выполнение.

Любое расхождение — заводить как отдельную задачу, а не чинить на ходу.

- [ ] **Шаг 4: Написать README**

`README.md`:

```markdown
# Инструмент для технических собеседований

Общий редактор кода, голос и видео в одном окне. Текст синхронизируется через
канал данных LiveKit, код выполняется в браузере.

## Запуск

```bash
npm install
cp .env.example .env   # заполнить ключами проекта LiveKit
npm run dev
```

## Команды

- `npm run dev` — dev-сервер вместе с эндпоинтом выдачи токенов
- `npm test` — весь набор тестов
- `npm run test:watch` — тесты в режиме наблюдения
- `npx vitest run src/sync/provider.test.ts` — один файл тестов
- `npx vitest run -t "подключившийся позже"` — один тест по имени
- `npm run typecheck` — проверка типов
- `npm run build` — сборка

## Ограничения текущей версии

- Языки: JavaScript и TypeScript. Типы срезаются, но не проверяются.
- Текст не сохраняется: когда выходит последний участник, код исчезает.
- Ролей и авторизации нет: токен выдаётся любому запросившему.

Дизайн: `docs/superpowers/specs/2026-08-30-pair-interview-editor-design.md`
```

- [ ] **Шаг 5: Коммит**

```bash
git add README.md
git commit -m "docs: README с запуском, командами и ограничениями"
```
