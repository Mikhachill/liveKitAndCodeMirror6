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
