import type { TransactionFilters } from './types'

const filterKeys = ['description', 'accountId', 'categoryId', 'tagId', 'startDate', 'endDate'] as const

export function transactionFiltersFromQuery(query: Record<string, unknown>): TransactionFilters {
  const filters: TransactionFilters = {}

  for (const key of filterKeys) {
    const value = query[key]
    if (typeof value !== 'string' || !value.trim()) continue
    filters[key] = value.trim()
  }

  return filters
}

export function transactionFiltersToQuery(filters: TransactionFilters): Record<string, string> {
  const query: Record<string, string> = {}

  for (const key of filterKeys) {
    const value = filters[key]
    if (value === undefined || value === null || String(value).trim() === '') continue
    query[key] = String(value).trim()
  }

  return query
}
