import { IncomingMessage, ServerResponse } from 'node:http'
import { Socket } from 'node:net'
import { describe, expect, it, vi } from 'vitest'
import { withRequestAbort } from '../server/utils/request-abort'

function response() {
  return new ServerResponse(new IncomingMessage(new Socket()))
}

describe('server generation cancellation', () => {
  it('propagates a browser disconnect to the downstream request and removes listeners', async () => {
    const res = response()
    let signal!: AbortSignal
    const pending = withRequestAbort(res, (requestSignal) => {
      signal = requestSignal
      return new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      })
    })
    const rejection = expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    res.emit('close')
    await rejection
    expect(signal.aborted).toBe(true)
    expect(res.listenerCount('close')).toBe(0)
  })

  it('does not start generation if the client has already disconnected', async () => {
    const res = response()
    res.destroyed = true
    const work = vi.fn()
    await expect(withRequestAbort(res, work)).rejects.toMatchObject({ name: 'AbortError' })
    expect(work).not.toHaveBeenCalled()
    expect(res.listenerCount('close')).toBe(0)
  })

  it('cleans up successful requests without aborting their signal', async () => {
    const res = response()
    let signal!: AbortSignal
    expect(await withRequestAbort(res, async (requestSignal) => {
      signal = requestSignal
      return 'Reply'
    })).toBe('Reply')
    res.emit('close')
    expect(signal.aborted).toBe(false)
    expect(res.listenerCount('close')).toBe(0)
  })

  it('times out generation and cleans up the disconnect listener', async () => {
    vi.useFakeTimers()
    try {
      const res = response()
      const pending = withRequestAbort(res, signal => new Promise((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      }), 50)
      const rejection = expect(pending).rejects.toMatchObject({ name: 'TimeoutError' })
      await vi.advanceTimersByTimeAsync(50)
      await rejection
      expect(res.listenerCount('close')).toBe(0)
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })
})
