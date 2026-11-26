import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { Toast } from '../../src/components/Toast'

describe('Toast', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('renderiza a mensagem com role="status"', () => {
    render(<Toast mensagem="Parcela #1 baixada." onFechar={vi.fn()} />)
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('Parcela #1 baixada.')
  })

  it('dispara onFechar após duracaoMs configurado', () => {
    const onFechar = vi.fn()
    render(<Toast mensagem="Salvo!" onFechar={onFechar} duracaoMs={1500} />)

    act(() => {
      vi.advanceTimersByTime(1499)
    })
    expect(onFechar).not.toHaveBeenCalled()

    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(onFechar).toHaveBeenCalledTimes(1)
  })

  it('limpa o temporizador se o componente for desmontado antes do prazo', () => {
    const onFechar = vi.fn()
    const { unmount } = render(<Toast mensagem="Salvo!" onFechar={onFechar} duracaoMs={2000} />)

    unmount()
    act(() => {
      vi.advanceTimersByTime(5000)
    })

    expect(onFechar).not.toHaveBeenCalled()
  })
})
