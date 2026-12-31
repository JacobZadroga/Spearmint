import { effectScope } from 'vue'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Transaction } from '../shared/types'
import { useStoredAiCategory } from '../app/composables/useStoredAiCategory'

afterEach(() => { vi.useRealTimers() })

describe('stored category suggestions on the review page', () => {
  it('refreshes stored categories without generating model requests', async () => {
    vi.useFakeTimers()
    const fetch = vi.fn().mockResolvedValue({ id: 1, categorySuggestion: null })
    const apply = vi.fn()
    const scope = effectScope()
    const state = scope.run(() => useStoredAiCategory(fetch, apply))!
    state.watchTransaction(1)
    await vi.advanceTimersByTimeAsync(0)
    fetch.mockResolvedValue({ id: 1, categorySuggestion: { categoryId: 5, categoryName: 'Dining' } })
    await vi.advanceTimersByTimeAsync(3_000)
    expect(apply).toHaveBeenLastCalledWith({ id: 1, categorySuggestion: { categoryId: 5, categoryName: 'Dining' } })
    scope.stop()
    await vi.advanceTimersByTimeAsync(3_000)
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('ignores late responses when advancing to the next transaction', async () => {
    let resolve!: (transaction: Transaction) => void
    const fetch = vi.fn().mockImplementationOnce(() => new Promise<Transaction>(done => { resolve = done }))
      .mockResolvedValue({ id: 2, categorySuggestion: { categoryId: 8 } })
    const apply = vi.fn()
    const scope = effectScope()
    const state = scope.run(() => useStoredAiCategory(fetch, apply))!
    state.watchTransaction(1)
    state.watchTransaction(2)
    resolve({ id: 1, categorySuggestion: { categoryId: 5 } } as Transaction)
    await Promise.resolve()
    expect(apply).toHaveBeenCalledTimes(1)
    expect(apply).toHaveBeenCalledWith({ id: 2, categorySuggestion: { categoryId: 8 } })
    expect(fetch.mock.calls[0]![1].aborted).toBe(true)
    scope.stop()
  })
})
