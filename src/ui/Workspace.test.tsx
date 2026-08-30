// @vitest-environment jsdom
import { StrictMode, type ReactNode } from 'react'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { Awareness } from 'y-protocols/awareness'
import { RoomEvent } from 'livekit-client'
import { LiveKitTransport } from '../sync/liveKitTransport'

type Listener = (...args: unknown[]) => void

const { getRoom, resetRoom } = vi.hoisted(() => {
  class FakeRoom {
    state: 'connected' | 'disconnected' | 'reconnecting' = 'connected'
    readonly localParticipant: {
      identity: string
      name: string
      metadata: string | undefined
      publishData: (...args: unknown[]) => Promise<void>
    }

    private readonly listeners = new Map<string, Set<Listener>>()

    constructor(identity = 'me#abc') {
      this.localParticipant = {
        identity,
        name: 'Михаил',
        metadata: undefined,
        publishData: () => Promise.resolve(),
      }
    }

    on(event: string, callback: Listener): this {
      const set = this.listeners.get(event) ?? new Set<Listener>()
      set.add(callback)
      this.listeners.set(event, set)
      return this
    }

    off(event: string, callback: Listener): this {
      this.listeners.get(event)?.delete(callback)
      return this
    }

    listenerCount(event: string): number {
      return this.listeners.get(event)?.size ?? 0
    }

    emit(event: string, ...args: unknown[]): void {
      for (const callback of [...(this.listeners.get(event) ?? [])]) callback(...args)
    }
  }

  let room = new FakeRoom()
  return {
    getRoom: (): FakeRoom => room,
    resetRoom: (): void => {
      room = new FakeRoom()
    },
  }
})

const { collabEditorCalls } = vi.hoisted(() => ({
  collabEditorCalls: [] as { doc: Y.Doc; awareness: Awareness }[],
}))

vi.mock('@livekit/components-react', () => ({
  useRoomContext: () => getRoom(),
  useTracks: () => [],
  GridLayout: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  ParticipantTile: () => <div />,
  ControlBar: () => <div />,
}))

vi.mock('react-resizable-panels', () => ({
  Group: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Panel: ({ children }: { children?: ReactNode }) => <div>{children}</div>,
  Separator: () => <div />,
}))

vi.mock('../editor/CollabEditor', () => ({
  CollabEditor: ({ doc, awareness }: { doc: Y.Doc; awareness: Awareness }) => {
    collabEditorCalls.push({ doc, awareness })
    return <div data-testid="collab-editor" />
  },
}))

import { Workspace } from './Workspace'

beforeEach(() => {
  resetRoom()
  collabEditorCalls.length = 0
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('Workspace — переподключение', () => {
  it('показывает баннер при Reconnecting и убирает его при Reconnected', async () => {
    render(<Workspace room="interview-42" />)
    await waitFor(() => expect(collabEditorCalls.length).toBeGreaterThan(0))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()

    act(() => getRoom().emit(RoomEvent.Reconnecting))
    expect(screen.getByRole('status')).toHaveTextContent('Переподключение')

    act(() => getRoom().emit(RoomEvent.Reconnected))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('при Reconnected заново запрашивает синхронизацию (шлёт sync step в топик y-doc)', async () => {
    const sendSpy = vi.spyOn(LiveKitTransport.prototype, 'send')
    render(<Workspace room="interview-42" />)
    await waitFor(() => expect(collabEditorCalls.length).toBeGreaterThan(0))
    sendSpy.mockClear()

    act(() => getRoom().emit(RoomEvent.Reconnected))

    expect(sendSpy).toHaveBeenCalledWith('y-doc', expect.anything(), expect.anything())
  })

  it('снимает подписки на события комнаты при размонтировании', async () => {
    const { unmount } = render(<Workspace room="interview-42" />)
    await waitFor(() => expect(collabEditorCalls.length).toBeGreaterThan(0))
    expect(getRoom().listenerCount(RoomEvent.Reconnecting)).toBeGreaterThan(0)
    expect(getRoom().listenerCount(RoomEvent.Reconnected)).toBeGreaterThan(0)
    expect(getRoom().listenerCount(RoomEvent.Disconnected)).toBeGreaterThan(0)

    unmount()

    expect(getRoom().listenerCount(RoomEvent.Reconnecting)).toBe(0)
    expect(getRoom().listenerCount(RoomEvent.Reconnected)).toBe(0)
    expect(getRoom().listenerCount(RoomEvent.Connected)).toBe(0)
    expect(getRoom().listenerCount(RoomEvent.Disconnected)).toBe(0)
    expect(getRoom().listenerCount(RoomEvent.ParticipantMetadataChanged)).toBe(0)
  })

  it('на терминальном Disconnected снимает баннер «Переподключение…» и сообщает о потере связи', async () => {
    render(<Workspace room="interview-42" />)
    await waitFor(() => expect(collabEditorCalls.length).toBeGreaterThan(0))

    act(() => getRoom().emit(RoomEvent.Reconnecting))
    expect(screen.getByRole('status')).toHaveTextContent('Переподключение')

    // LiveKit исчерпал попытки: Disconnected наступает без Reconnected.
    act(() => getRoom().emit(RoomEvent.Disconnected))

    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('потеряна')
  })

  it('Disconnected без предшествующего Reconnecting тоже сообщает о потере связи', async () => {
    render(<Workspace room="interview-42" />)
    await waitFor(() => expect(collabEditorCalls.length).toBeGreaterThan(0))

    act(() => getRoom().emit(RoomEvent.Disconnected))

    expect(screen.getByRole('alert')).toHaveTextContent('потеряна')
  })
})

describe('Workspace — жизненный цикл документа', () => {
  it('создаёт Y.Doc и Awareness и передаёт их в редактор', async () => {
    render(<Workspace room="interview-42" />)
    await waitFor(() => expect(collabEditorCalls.length).toBeGreaterThan(0))
    const last = collabEditorCalls.at(-1)
    expect(last?.doc).toBeInstanceOf(Y.Doc)
    expect(last?.awareness).toBeInstanceOf(Awareness)
  })

  it('под StrictMode не остаётся с уничтоженными doc/awareness после двойного прогона эффектов', async () => {
    const originalDocDestroy = Y.Doc.prototype.destroy
    const destroyedDocs: Y.Doc[] = []
    vi.spyOn(Y.Doc.prototype, 'destroy').mockImplementation(function (this: Y.Doc) {
      destroyedDocs.push(this)
      originalDocDestroy.call(this)
    })

    const originalAwarenessDestroy = Awareness.prototype.destroy
    const destroyedAwareness: Awareness[] = []
    vi.spyOn(Awareness.prototype, 'destroy').mockImplementation(function (this: Awareness) {
      destroyedAwareness.push(this)
      originalAwarenessDestroy.call(this)
    })

    render(
      <StrictMode>
        <Workspace room="interview-42" />
      </StrictMode>,
    )
    await waitFor(() => expect(collabEditorCalls.length).toBeGreaterThan(0))

    const last = collabEditorCalls.at(-1)
    expect(last).toBeDefined()
    expect(destroyedDocs).not.toContain(last?.doc)
    expect(destroyedAwareness).not.toContain(last?.awareness)
    // Awareness всё ещё живая: обновление локального состояния не бросает исключение.
    expect(() => last?.awareness.setLocalStateField('user', { name: 'проверка' })).not.toThrow()
  })
})

describe('Workspace — роль участника', () => {
  it('изначально берёт роль из уже заполненной metadata', async () => {
    getRoom().localParticipant.metadata = JSON.stringify({ role: 'candidate' })
    render(<Workspace room="interview-42" />)
    expect(await screen.findByText('Кандидат')).toBeInTheDocument()
  })

  it('обновляет роль при подключении, когда metadata появляется позже', async () => {
    render(<Workspace room="interview-42" />)
    expect(screen.getByText('Собеседующий')).toBeInTheDocument()

    getRoom().localParticipant.metadata = JSON.stringify({ role: 'candidate' })
    act(() => getRoom().emit(RoomEvent.Connected))

    expect(await screen.findByText('Кандидат')).toBeInTheDocument()
  })

  it('обновляет роль при ParticipantMetadataChanged для локального участника', async () => {
    render(<Workspace room="interview-42" />)
    expect(screen.getByText('Собеседующий')).toBeInTheDocument()

    getRoom().localParticipant.metadata = JSON.stringify({ role: 'candidate' })
    act(() =>
      getRoom().emit(RoomEvent.ParticipantMetadataChanged, undefined, getRoom().localParticipant),
    )

    expect(await screen.findByText('Кандидат')).toBeInTheDocument()
  })

  it('не реагирует на ParticipantMetadataChanged чужого участника', async () => {
    render(<Workspace room="interview-42" />)
    expect(screen.getByText('Собеседующий')).toBeInTheDocument()

    getRoom().localParticipant.metadata = JSON.stringify({ role: 'candidate' })
    act(() =>
      getRoom().emit(RoomEvent.ParticipantMetadataChanged, undefined, {
        identity: 'кто-то-другой',
      }),
    )

    expect(screen.getByText('Собеседующий')).toBeInTheDocument()
  })

  it('снимает подписку на ParticipantMetadataChanged при размонтировании', async () => {
    const { unmount } = render(<Workspace room="interview-42" />)
    await waitFor(() => expect(collabEditorCalls.length).toBeGreaterThan(0))
    expect(getRoom().listenerCount(RoomEvent.ParticipantMetadataChanged)).toBeGreaterThan(0)

    unmount()

    expect(getRoom().listenerCount(RoomEvent.ParticipantMetadataChanged)).toBe(0)
  })
})
