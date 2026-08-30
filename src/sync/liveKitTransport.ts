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
  on(event: string, callback: (...args: unknown[]) => void): void
  off(event: string, callback: (...args: unknown[]) => void): void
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
    this.room.on(DATA_RECEIVED, callback as (...args: unknown[]) => void)
    return () => this.room.off(DATA_RECEIVED, callback as (...args: unknown[]) => void)
  }

  onPeerJoin(handler: (peerId: string) => void): () => void {
    const callback = (participant: { identity: string }): void => handler(participant.identity)
    this.room.on(PARTICIPANT_CONNECTED, callback as (...args: unknown[]) => void)
    return () => this.room.off(PARTICIPANT_CONNECTED, callback as (...args: unknown[]) => void)
  }
}
