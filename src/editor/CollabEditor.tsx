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
