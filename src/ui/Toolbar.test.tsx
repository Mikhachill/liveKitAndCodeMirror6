// @vitest-environment jsdom
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Toolbar } from './Toolbar'

afterEach(cleanup)

const props = {
  room: 'interview-42',
  language: 'javascript' as const,
  onLanguageChange: vi.fn(),
  running: false,
  onRun: vi.fn(),
  onStop: vi.fn(),
  role: 'interviewer' as const,
}

describe('Toolbar', () => {
  it('показывает название комнаты', () => {
    render(<Toolbar {...props} />)
    expect(screen.getByText(/interview-42/)).toBeInTheDocument()
  })

  it('предлагает оба языка', () => {
    render(<Toolbar {...props} />)
    const options = screen.getAllByRole('option').map((o) => o.textContent)
    expect(options).toEqual(['JavaScript', 'TypeScript'])
  })

  it('сообщает о смене языка', async () => {
    const onLanguageChange = vi.fn()
    render(<Toolbar {...props} onLanguageChange={onLanguageChange} />)
    await userEvent.selectOptions(screen.getByLabelText('Язык'), 'typescript')
    expect(onLanguageChange).toHaveBeenCalledWith('typescript')
  })

  it('запускает код по нажатию кнопки', async () => {
    const onRun = vi.fn()
    render(<Toolbar {...props} onRun={onRun} />)
    await userEvent.click(screen.getByRole('button', { name: 'Запустить' }))
    expect(onRun).toHaveBeenCalled()
  })

  it('во время выполнения предлагает остановку', () => {
    render(<Toolbar {...props} running />)
    expect(screen.getByRole('button', { name: 'Остановить' })).toBeInTheDocument()
  })

  it('останавливает выполнение по нажатию', async () => {
    const onStop = vi.fn()
    render(<Toolbar {...props} running onStop={onStop} />)
    await userEvent.click(screen.getByRole('button', { name: 'Остановить' }))
    expect(onStop).toHaveBeenCalled()
  })

  it('во время выполнения не даёт менять язык', () => {
    render(<Toolbar {...props} running />)
    expect(screen.getByLabelText('Язык')).toBeDisabled()
  })

  it('показывает роль участника', () => {
    render(<Toolbar {...props} role="candidate" />)
    expect(screen.getByText('Кандидат')).toBeInTheDocument()
  })
})
