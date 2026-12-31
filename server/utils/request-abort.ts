import type { ServerResponse } from 'node:http'

/** Stop downstream work when the browser disconnects, or the request times out. */
export async function withRequestAbort<T>(
  response: Pick<ServerResponse, 'once' | 'off' | 'destroyed' | 'writableEnded'>,
  work: (signal: AbortSignal) => Promise<T>,
  timeoutMs = 120_000
): Promise<T> {
  const controller = new AbortController()
  const cancel = () => {
    if (!response.writableEnded) controller.abort()
  }
  response.once('close', cancel)
  const timer = setTimeout(() => controller.abort(new DOMException('Request timed out', 'TimeoutError')), timeoutMs)
  try {
    if (response.destroyed && !response.writableEnded) controller.abort()
    controller.signal.throwIfAborted()
    return await work(controller.signal)
  } finally {
    clearTimeout(timer)
    response.off('close', cancel)
  }
}
