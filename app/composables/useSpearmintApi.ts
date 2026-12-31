import type {
  Account,
  AccountBalance,
  Category,
  ImportBatch,
  ImportPreview,
  ImportRequest,
  ImportResult,
  Transaction,
  TransactionCreate,
  TransactionFilters,
  TransactionSplitInput,
  TransactionSplitSummary,
  TransactionUpdate,
  AdminQueryRequest,
  AdminQueryResult
} from '#shared/types'

export function useSpearmintApi() {
  return {
    admin: {
      query: (adminKey: string, body: AdminQueryRequest) =>
        $fetch<AdminQueryResult>('/api/admin/query', {
          method: 'POST',
          headers: { 'x-spearmint-admin-key': adminKey },
          body
        })
    },
    accounts: {
      all: () => $fetch<Account[]>('/api/accounts'),
      balances: () => $fetch<AccountBalance[]>('/api/balances'),
      create: (body: Pick<Account, 'name' | 'type'>) =>
        $fetch<Account>('/api/accounts', { method: 'POST', body }),
      update: (id: number, body: Pick<Account, 'name' | 'type'>) =>
        $fetch<Account>(`/api/accounts/${id}`, { method: 'PUT', body }),
      remove: (id: number) =>
        $fetch<null>(`/api/accounts/${id}`, { method: 'DELETE' })
    },
    categories: {
      all: () => $fetch<Category[]>('/api/categories'),
      create: (body: Omit<Category, 'id'>) =>
        $fetch<Category>('/api/categories', { method: 'POST', body }),
      update: (id: number, body: Omit<Category, 'id'>) =>
        $fetch<Category>(`/api/categories/${id}`, { method: 'PUT', body }),
      remove: (id: number) =>
        $fetch<null>(`/api/categories/${id}`, { method: 'DELETE' })
    },
    transactions: {
      all: (query: TransactionFilters = {}) =>
        $fetch<Transaction[]>('/api/transactions', { query }),
      create: (body: TransactionCreate) =>
        $fetch<Transaction>('/api/transactions', { method: 'POST', body }),
      one: (id: number, signal?: AbortSignal) =>
        $fetch<Transaction>(`/api/transactions/${id}`, { signal }),
      update: (id: number, body: TransactionUpdate) =>
        $fetch<Transaction>(`/api/transactions/${id}`, { method: 'PATCH', body }),
      remove: (id: number) =>
        $fetch<null>(`/api/transactions/${id}`, { method: 'DELETE' }),
      splits: (id: number) =>
        $fetch<TransactionSplitSummary>(`/api/transactions/${id}/splits`),
      saveSplits: (id: number, parts: TransactionSplitInput[]) =>
        $fetch<TransactionSplitSummary>(`/api/transactions/${id}/splits`, { method: 'PUT', body: { parts } }),
      import: (body: ImportRequest) =>
        $fetch<ImportResult>('/api/transactions/import', { method: 'POST', body }),
      previewImport: (body: ImportRequest) =>
        $fetch<ImportPreview>('/api/transactions/import/preview', { method: 'POST', body }),
      importBatches: () => $fetch<ImportBatch[]>('/api/transactions/import/batches'),
      undoImport: (id: number) =>
        $fetch<ImportBatch>(`/api/transactions/import/batches/${id}`, { method: 'DELETE' })
    }
  }
}
