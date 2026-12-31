import { describe, expect, it } from 'vitest'
import { transactionFiltersFromQuery, transactionFiltersToQuery } from '../shared/transaction-filters'

describe('transaction filter query state', () => {
  it('reads supported filters from a route query', () => {
    expect(transactionFiltersFromQuery({
      description: '  coffee shop ',
      accountId: '2',
      categoryId: '7',
      startDate: '2026-01-01',
      endDate: '2026-01-31',
      unrelated: 'ignored'
    })).toEqual({
      description: 'coffee shop',
      accountId: '2',
      categoryId: '7',
      startDate: '2026-01-01',
      endDate: '2026-01-31'
    })
  })

  it('omits empty values and serializes numeric IDs', () => {
    expect(transactionFiltersToQuery({
      description: 'coffee',
      accountId: 2,
      categoryId: '',
      startDate: '',
      endDate: undefined
    })).toEqual({ description: 'coffee', accountId: '2' })
  })

  it('ignores repeated query values instead of choosing one ambiguously', () => {
    expect(transactionFiltersFromQuery({ description: ['coffee', 'tea'] })).toEqual({})
  })
})
