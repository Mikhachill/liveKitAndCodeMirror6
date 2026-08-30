// @vitest-environment jsdom
import { act, render, screen, cleanup, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { onErrorHandlers } = vi.hoisted(() => ({
  onErrorHandlers: [] as ((error: Error) => void)[],
}))

vi.mock('./livekit/fetchToken', () => ({ fetchToken: vi.fn() }))
vi.mock('./ui/Workspace', () => ({
  Workspace: ({ room }: { room: string }) => <div>рабочий экран {room}</div>,
}))
vi.mock('@livekit/components-react', () => ({
  LiveKitRoom: ({
    children,
    onError,
  }: {
    children: React.ReactNode
    onError?: (error: Error) => void
  }) => {
    if (onError) onErrorHandlers.push(onError)
    return <div>{children}</div>
  },
}))

import { fetchToken } from './livekit/fetchToken'
import App from './App'

beforeEach(() => {
  vi.stubEnv('VITE_LIVEKIT_URL', 'wss://example.livekit.cloud')
  onErrorHandlers.length = 0
  vi.mocked(fetchToken).mockClear()
})

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
})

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

  it('без VITE_LIVEKIT_URL сообщает об этом и не запрашивает токен', async () => {
    vi.stubEnv('VITE_LIVEKIT_URL', '')
    render(<App />)
    await join()
    expect(await screen.findByRole('alert')).toHaveTextContent('VITE_LIVEKIT_URL')
    expect(fetchToken).not.toHaveBeenCalled()
  })

  it('при ошибке подключения к комнате возвращает на экран входа с сообщением', async () => {
    vi.mocked(fetchToken).mockResolvedValue('jwt')
    render(<App />)
    await join()
    await screen.findByText('рабочий экран interview-42')

    const onError = onErrorHandlers.at(-1)
    expect(onError).toBeTypeOf('function')
    act(() => onError?.(new Error('токен отклонён')))

    expect(await screen.findByRole('alert')).toHaveTextContent('токен отклонён')
    expect(screen.getByRole('button', { name: 'Войти' })).toBeInTheDocument()
  })

  it('при отказе в доступе к камере/микрофону сессию не рвёт', async () => {
    vi.mocked(fetchToken).mockResolvedValue('jwt')
    render(<App />)
    await join()
    await screen.findByText('рабочий экран interview-42')

    const onError = onErrorHandlers.at(-1)
    expect(onError).toBeTypeOf('function')
    act(() => onError?.(new DOMException('пользователь отклонил разрешение', 'NotAllowedError')))

    // Сессия жива: рабочий экран остаётся, вход не появляется.
    expect(screen.getByText('рабочий экран interview-42')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Войти' })).not.toBeInTheDocument()
  })

  it('при занятой камере (NotReadableError) сессию не рвёт', async () => {
    vi.mocked(fetchToken).mockResolvedValue('jwt')
    render(<App />)
    await join()
    await screen.findByText('рабочий экран interview-42')

    const onError = onErrorHandlers.at(-1)
    act(() => onError?.(new DOMException('устройство занято', 'NotReadableError')))

    expect(screen.getByText('рабочий экран interview-42')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Войти' })).not.toBeInTheDocument()
  })
})
