import { useEffect, useMemo, useRef, useState } from 'react'
import * as Y from 'yjs'
import { Awareness } from 'y-protocols/awareness'
import { Group, Panel, Separator } from 'react-resizable-panels'
import {
  ControlBar,
  GridLayout,
  ParticipantTile,
  useRoomContext,
  useTracks,
} from '@livekit/components-react'
import { RoomEvent, Track, type Room } from 'livekit-client'
import { CollabEditor } from '../editor/CollabEditor'
import { LiveKitTransport, type RoomLike } from '../sync/liveKitTransport'
import { LiveKitYjsProvider } from '../sync/provider'
import { runCode, type RunHandle } from '../runner/runCode'
import type { Language, RunEvent } from '../runner/types'
import { parseRole } from '../livekit/role'
import { OutputPanel } from './OutputPanel'
import { Toolbar } from './Toolbar'

const COLORS = ['#30bced', '#6eeb83', '#ffbc42', '#ecd444', '#ee6352']

/**
 * LiveKitTransport принимает узкий структурный тип RoomLike с методами
 * on/off вида (event: string, cb: (...args: unknown[]) => void). Настоящий
 * Room из livekit-client — типизированный эмиттер с дженериками и не
 * присваивается к RoomLike напрямую. Адаптируем на границе, не ослабляя
 * сам RoomLike и не трогая liveKitTransport.ts.
 */
function toRoomLike(room: Room): RoomLike {
  return {
    localParticipant: room.localParticipant,
    on: (event, callback) => {
      room.on(event as Parameters<Room['on']>[0], callback as never)
    },
    off: (event, callback) => {
      room.off(event as Parameters<Room['off']>[0], callback as never)
    },
  }
}

export function Workspace({ room: roomName }: { room: string }) {
  const room = useRoomContext()
  const role = parseRole(room.localParticipant.metadata)
  const [language, setLanguage] = useState<Language>('javascript')
  const [events, setEvents] = useState<RunEvent[]>([])
  const [running, setRunning] = useState(false)
  const handle = useRef<RunHandle | null>(null)

  const { doc, awareness } = useMemo(() => {
    const created = new Y.Doc()
    return { doc: created, awareness: new Awareness(created) }
  }, [])

  useEffect(() => {
    const provider = new LiveKitYjsProvider(doc, awareness, new LiveKitTransport(toRoomLike(room)))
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
        role={role}
        language={language}
        onLanguageChange={setLanguage}
        running={running}
        onRun={run}
        onStop={stop}
      />
      <Group orientation="horizontal" className="panels">
        <Panel defaultSize={70} minSize={30}>
          <CollabEditor doc={doc} awareness={awareness} language={language} />
        </Panel>
        <Separator className="handle" />
        <Panel defaultSize={30} minSize={15} collapsible>
          <Group orientation="vertical" className="panels-vertical">
            <Panel defaultSize={45} minSize={15} collapsible>
              <GridLayout tracks={tracks}>
                <ParticipantTile />
              </GridLayout>
              <ControlBar variation="minimal" />
            </Panel>
            <Separator className="handle" />
            <Panel defaultSize={55} minSize={15} collapsible>
              <OutputPanel events={events} running={running} />
            </Panel>
          </Group>
        </Panel>
      </Group>
    </div>
  )
}
