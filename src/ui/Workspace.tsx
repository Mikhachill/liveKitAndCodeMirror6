import { useEffect, useRef, useState } from 'react'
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
import type { Role } from '../token/createToken'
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

interface CollabDoc {
  doc: Y.Doc
  awareness: Awareness
}

type ConnectionStatus = 'connected' | 'reconnecting' | 'disconnected'

export function Workspace({ room: roomName }: { room: string }) {
  const room = useRoomContext()
  const [role, setRole] = useState<Role>(() => parseRole(room.localParticipant.metadata))
  const [language, setLanguage] = useState<Language>('javascript')
  const [events, setEvents] = useState<RunEvent[]>([])
  const [running, setRunning] = useState(false)
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>('connected')
  const [collab, setCollab] = useState<CollabDoc | null>(null)
  const handle = useRef<RunHandle | null>(null)

  // Y.Doc и Awareness создаются и уничтожаются в одном и том же эффекте.
  // В StrictMode эффект перезапускается сразу после первой очистки, а
  // useMemo между этими прогонами не пересчитывается — второй прогон
  // работал бы с уже уничтоженными объектами (Awareness.destroy() гасит
  // её внутренний интервал навсегда, чужие курсоры переставали бы
  // протухать). Поэтому жизненный цикл документа держится в состоянии, а
  // не в useMemo, и полностью укладывается в границы эффекта.
  useEffect(() => {
    const doc = new Y.Doc()
    const awareness = new Awareness(doc)
    const provider = new LiveKitYjsProvider(doc, awareness, new LiveKitTransport(toRoomLike(room)))
    awareness.setLocalStateField('user', {
      name: room.localParticipant.name ?? 'участник',
      color: COLORS[doc.clientID % COLORS.length],
    })
    setCollab({ doc, awareness })

    // Комната может быть ещё не подключена в момент монтирования.
    if (room.state === 'connected') provider.connect()
    const onConnected = () => {
      provider.connect()
      setConnectionStatus('connected')
    }
    const onReconnecting = () => setConnectionStatus('reconnecting')
    // RoomEvent.Reconnected не сопровождается повторным Connected, поэтому
    // обмен векторами состояния запускаем здесь: он сам вычислит и
    // подтянет всё, что не доехало во время разрыва.
    const onReconnected = () => {
      provider.connect()
      setConnectionStatus('connected')
    }
    // Терминальное состояние: LiveKit исчерпал попытки переподключения (или
    // разрыв произошёл без переподключения вовсе). Reconnected в этом
    // случае не наступит — без отдельной обработки баннер «Переподключение…»
    // повис бы навсегда.
    const onDisconnected = () => setConnectionStatus('disconnected')
    room.on(RoomEvent.Connected, onConnected)
    room.on(RoomEvent.Reconnecting, onReconnecting)
    room.on(RoomEvent.Reconnected, onReconnected)
    room.on(RoomEvent.Disconnected, onDisconnected)

    return () => {
      room.off(RoomEvent.Connected, onConnected)
      room.off(RoomEvent.Reconnecting, onReconnecting)
      room.off(RoomEvent.Reconnected, onReconnected)
      room.off(RoomEvent.Disconnected, onDisconnected)
      provider.destroy()
      awareness.destroy()
      doc.destroy()
      setCollab(null)
    }
  }, [room])

  // Роль читается из metadata локального участника. На первом рендере
  // комната может быть ещё не подключена, metadata пуста — держим роль в
  // состоянии и обновляем по факту подключения и по изменению metadata.
  useEffect(() => {
    const updateRole = () => setRole(parseRole(room.localParticipant.metadata))
    updateRole()
    const onMetadataChanged = (
      _metadata: string | undefined,
      participant: { identity: string },
    ): void => {
      if (participant.identity === room.localParticipant.identity) updateRole()
    }
    room.on(RoomEvent.Connected, updateRole)
    room.on(RoomEvent.ParticipantMetadataChanged, onMetadataChanged)
    return () => {
      room.off(RoomEvent.Connected, updateRole)
      room.off(RoomEvent.ParticipantMetadataChanged, onMetadataChanged)
    }
  }, [room])

  const tracks = useTracks([Track.Source.Camera], { onlySubscribed: false })

  const run = () => {
    if (!collab) return
    handle.current?.cancel()
    setEvents([])
    setRunning(true)
    handle.current = runCode(collab.doc.getText('code').toString(), language, (event) => {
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
      {connectionStatus === 'reconnecting' ? (
        <div role="status" className="reconnect-banner">
          Переподключение…
        </div>
      ) : null}
      {connectionStatus === 'disconnected' ? (
        <div role="alert" className="reconnect-banner reconnect-banner--lost">
          Связь с комнатой потеряна. Обновите страницу, чтобы переподключиться.
        </div>
      ) : null}
      <Group orientation="horizontal" className="panels">
        <Panel defaultSize={70} minSize={30}>
          {collab ? (
            <CollabEditor doc={collab.doc} awareness={collab.awareness} language={language} />
          ) : null}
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
