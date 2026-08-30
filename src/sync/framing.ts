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

    entry.chunks[index] = chunk.slice()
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
