// @vitest-environment jsdom
import { render, screen, cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import type { RunEvent } from '../runner/types'
import { OutputPanel } from './OutputPanel'

afterEach(cleanup)

const log = (text: string): RunEvent => ({ type: 'log', level: 'log', text })

describe('OutputPanel', () => {
  it('без событий подсказывает, что делать', () => {
    render(<OutputPanel events={[]} running={false} />)
    expect(screen.getByText(/Запустите код/)).toBeInTheDocument()
  })

  it('показывает строки вывода по порядку', () => {
    render(<OutputPanel events={[log('первая'), log('вторая')]} running={false} />)
    const rows = screen.getAllByRole('listitem')
    expect(rows.map((r) => r.textContent)).toEqual(['первая', 'вторая'])
  })

  it('помечает вывод об ошибке', () => {
    const events: RunEvent[] = [{ type: 'log', level: 'error', text: 'плохо' }]
    render(<OutputPanel events={events} running={false} />)
    expect(screen.getByText('плохо')).toHaveClass('level-error')
  })

  it('показывает исключение с сообщением', () => {
    const events: RunEvent[] = [{ type: 'error', message: 'Error: сломалось' }]
    render(<OutputPanel events={events} running={false} />)
    expect(screen.getByText('Error: сломалось')).toBeInTheDocument()
  })

  it('показывает стек исключения, если он есть', () => {
    const events: RunEvent[] = [{ type: 'error', message: 'Error: ой', stack: 'строка стека' }]
    render(<OutputPanel events={events} running={false} />)
    expect(screen.getByText(/строка стека/)).toBeInTheDocument()
  })

  it('объясняет превышение лимита времени', () => {
    render(<OutputPanel events={[{ type: 'timeout' }]} running={false} />)
    expect(screen.getByText(/Превышен лимит времени/)).toBeInTheDocument()
  })

  it('во время выполнения показывает индикатор', () => {
    render(<OutputPanel events={[]} running />)
    expect(screen.getByText('Выполняется…')).toBeInTheDocument()
  })

  it('после завершения индикатор пропадает', () => {
    render(<OutputPanel events={[log('готово')]} running={false} />)
    expect(screen.queryByText('Выполняется…')).toBeNull()
  })
})
