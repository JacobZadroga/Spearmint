import { onScopeDispose, ref } from 'vue'
import type { Transaction } from '#shared/types'

export function useStoredAiCategory(
  fetchTransaction: (id: number, signal: AbortSignal) => Promise<Transaction>,
  apply: (transaction: Transaction) => void
) {
  const error = ref('')
  let generation = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let controller: AbortController | undefined

  function stop() {
    generation++
    clearTimeout(timer)
    controller?.abort()
    error.value = ''
  }

  function watchTransaction(id: number) {
    stop()
    const requestGeneration = generation
    controller = new AbortController()
    const signal = controller.signal
    async function refresh() {
      try {
        const transaction = await fetchTransaction(id, signal)
        if (requestGeneration !== generation) return
        apply(transaction)
        error.value = ''
      }
      catch {
        if (requestGeneration !== generation) return
        error.value = 'Unable to refresh the category suggestion. Retrying; you can still choose a category.'
      }
      if (requestGeneration === generation) timer = setTimeout(refresh, 3_000)
    }
    void refresh()
  }

  onScopeDispose(stop)
  return { watchTransaction, stop, error }
}
