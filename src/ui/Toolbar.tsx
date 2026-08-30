import { LANGUAGES, LANGUAGE_LABELS, isLanguage } from '../editor/languages'
import type { Language } from '../runner/types'
import type { Role } from '../token/createToken'
import { ROLE_LABELS } from '../livekit/role'

export interface ToolbarProps {
  room: string
  language: Language
  onLanguageChange: (language: Language) => void
  running: boolean
  onRun: () => void
  onStop: () => void
  role: Role
}

export function Toolbar({
  room,
  language,
  onLanguageChange,
  running,
  onRun,
  onStop,
  role,
}: ToolbarProps) {
  return (
    <header className="toolbar">
      <span className="room">Комната: {room}</span>
      <span className="role">{ROLE_LABELS[role]}</span>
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
