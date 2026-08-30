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
