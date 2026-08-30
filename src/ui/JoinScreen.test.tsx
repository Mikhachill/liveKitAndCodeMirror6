// @vitest-environment jsdom
import { render, screen, cleanup } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { JoinScreen } from './JoinScreen'

afterEach(cleanup)

describe('JoinScreen', () => {
  it('кнопка входа заблокирована при пустых полях', () => {
    render(<JoinScreen onJoin={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Войти' })).toBeDisabled()
  })

  it('кнопка разблокируется после заполнения полей', async () => {
    render(<JoinScreen onJoin={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('Комната'), 'interview-42')
    await userEvent.type(screen.getByLabelText('Ваше имя'), 'Михаил')
    expect(screen.getByRole('button', { name: 'Войти' })).toBeEnabled()
  })

  it('передаёт введённые значения наружу', async () => {
    const onJoin = vi.fn()
    render(<JoinScreen onJoin={onJoin} />)
    await userEvent.type(screen.getByLabelText('Комната'), 'interview-42')
    await userEvent.type(screen.getByLabelText('Ваше имя'), 'Михаил')
    await userEvent.click(screen.getByRole('button', { name: 'Войти' }))
    expect(onJoin).toHaveBeenCalledWith('interview-42', 'Михаил')
  })

  it('обрезает пробелы по краям', async () => {
    const onJoin = vi.fn()
    render(<JoinScreen onJoin={onJoin} />)
    await userEvent.type(screen.getByLabelText('Комната'), '  комната  ')
    await userEvent.type(screen.getByLabelText('Ваше имя'), ' Михаил ')
    await userEvent.click(screen.getByRole('button', { name: 'Войти' }))
    expect(onJoin).toHaveBeenCalledWith('комната', 'Михаил')
  })

  it('поле с одними пробелами не разблокирует кнопку', async () => {
    render(<JoinScreen onJoin={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('Комната'), '   ')
    await userEvent.type(screen.getByLabelText('Ваше имя'), 'Михаил')
    expect(screen.getByRole('button', { name: 'Войти' })).toBeDisabled()
  })

  it('показывает ошибку', () => {
    render(<JoinScreen onJoin={vi.fn()} error="Сервер токенов недоступен" />)
    expect(screen.getByRole('alert')).toHaveTextContent('Сервер токенов недоступен')
  })

  it('без ошибки ничего не показывает', () => {
    render(<JoinScreen onJoin={vi.fn()} />)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('во время подключения кнопка заблокирована и меняет подпись', async () => {
    render(<JoinScreen onJoin={vi.fn()} busy />)
    expect(screen.getByRole('button', { name: 'Подключение…' })).toBeDisabled()
  })

  it('отправляет форму по нажатию Enter', async () => {
    const onJoin = vi.fn()
    render(<JoinScreen onJoin={onJoin} />)
    await userEvent.type(screen.getByLabelText('Комната'), 'к')
    await userEvent.type(screen.getByLabelText('Ваше имя'), 'Михаил{Enter}')
    expect(onJoin).toHaveBeenCalledWith('к', 'Михаил')
  })
})
