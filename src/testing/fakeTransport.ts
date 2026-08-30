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
