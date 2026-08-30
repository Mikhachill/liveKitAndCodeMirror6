// @vitest-environment jsdom
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('./livekit/fetchToken', () => ({ fetchToken: vi.fn() }))
vi.mock('./ui/Workspace', () => ({
  Workspace: ({ room }: { room: string }) => <div>рабочий экран {room}</div>,
}))
vi.mock('@livekit/components-react', () => ({
  LiveKitRoom: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}))

import { fetchToken } from './livekit/fetchToken'
import App from './App'

afterEach(cleanup)

async function join() {
  await userEvent.type(screen.getByLabelText('Комната'), 'interview-42')
  await userEvent.type(screen.getByLabelText('Ваше имя'), 'Михаил')
  await userEvent.click(screen.getByRole('button', { name: 'Войти' }))
}

describe('App', () => {
  it('начинается с экрана входа', () => {
    render(<App />)
    expect(screen.getByRole('button', { name: 'Войти' })).toBeInTheDocument()
  })

  it('запрашивает токен для указанной комнаты и имени', async () => {
    vi.mocked(fetchToken).mockResolvedValue('jwt')
    render(<App />)
    await join()
    await waitFor(() => expect(fetchToken).toHaveBeenCalledWith('interview-42', 'Михаил'))
  })

  it('после получения токена показывает рабочий экран', async () => {
    vi.mocked(fetchToken).mockResolvedValue('jwt')
    render(<App />)
    await join()
    expect(await screen.findByText('рабочий экран interview-42')).toBeInTheDocument()
  })

  it('ошибку получения токена показывает на экране входа', async () => {
    vi.mocked(fetchToken).mockRejectedValue(new Error('Сервер токенов недоступен'))
    render(<App />)
    await join()
    expect(await screen.findByRole('alert')).toHaveTextContent('Сервер токенов недоступен')
  })

  it('после ошибки остаётся на экране входа', async () => {
    vi.mocked(fetchToken).mockRejectedValue(new Error('нет связи'))
    render(<App />)
    await join()
    await screen.findByRole('alert')
    expect(screen.getByRole('button', { name: 'Войти' })).toBeInTheDocument()
  })
})
