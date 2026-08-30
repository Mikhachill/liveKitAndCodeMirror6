// @vitest-environment jsdom
import { render, cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { Awareness } from 'y-protocols/awareness'
import type { EditorView } from '@codemirror/view'
import { CollabEditor } from './CollabEditor'

afterEach(cleanup)

function mount(doc: Y.Doc, language: 'javascript' | 'typescript' = 'javascript') {
  let view: EditorView | undefined
  const awareness = new Awareness(doc)
  const utils = render(
    <CollabEditor
      doc={doc}
      awareness={awareness}
      language={language}
      onViewReady={(v) => {
        view = v
      }}
    />,
  )
  return { view: view as EditorView, awareness, ...utils }
}

describe('CollabEditor', () => {
  it('показывает текст, уже лежащий в документе', () => {
    const doc = new Y.Doc()
    doc.getText('code').insert(0, 'const x = 1')
    const { view } = mount(doc)
    expect(view.state.doc.toString()).toBe('const x = 1')
  })

  it('показывает пустой документ', () => {
    const { view } = mount(new Y.Doc())
    expect(view.state.doc.toString()).toBe('')
  })

  it('отражает правку, пришедшую в документ извне', () => {
    const doc = new Y.Doc()
    const { view } = mount(doc)
    doc.getText('code').insert(0, 'извне')
    expect(view.state.doc.toString()).toBe('извне')
  })

  it('переносит правку из редактора в документ', () => {
    const doc = new Y.Doc()
    const { view } = mount(doc)
    view.dispatch({ changes: { from: 0, insert: 'напечатано' } })
    expect(doc.getText('code').toString()).toBe('напечатано')
  })

  it('при смене языка сохраняет текст', () => {
    const doc = new Y.Doc()
    doc.getText('code').insert(0, 'const x: number = 1')
    const { rerender, view } = mount(doc, 'javascript')
    expect(view.state.doc.toString()).toBe('const x: number = 1')

    rerender(
      <CollabEditor doc={doc} awareness={new Awareness(doc)} language="typescript" />,
    )
    expect(doc.getText('code').toString()).toBe('const x: number = 1')
  })

  it('размонтирование проходит без ошибок', () => {
    const doc = new Y.Doc()
    const { unmount } = mount(doc)
    expect(() => unmount()).not.toThrow()
  })
})
