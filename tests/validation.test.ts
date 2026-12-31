import { describe, expect, it } from 'vitest'
import {
  categorySchema,
  importSchema,
  transactionCreateSchema,
  transactionFiltersSchema,
  transactionSplitsSchema,
  transactionUpdateSchema
} from '../server/utils/validation'

describe('manual transaction validation', () => {
  const valid = {
    date: '2026-08-16',
    accountId: 1,
    amount: -42.5,
    description: 'Dinner',
    categoryId: 2
  }

  it('accepts a complete manual transaction', () => {
    expect(transactionCreateSchema.safeParse(valid).success).toBe(true)
  })

  it('rejects zero amounts and invalid dates', () => {
    expect(transactionCreateSchema.safeParse({ ...valid, amount: 0 }).success).toBe(false)
    expect(transactionCreateSchema.safeParse({ ...valid, date: '08/16/2026' }).success).toBe(false)
  })
})

describe('import request validation', () => {
  const valid = { date: '2026-02-28', amount: -12.34, description: 'Coffee' }

  it.each([0, 12.345, 0.000000001, 10_000_000_000])('rejects the entire batch with an invalid amount of %s', (amount) => {
    expect(importSchema.safeParse({ accountId: 1, transactions: [valid, { ...valid, amount }] }).success).toBe(false)
  })

  it('rejects impossible dates and accepts the shared amount limit', () => {
    expect(importSchema.safeParse({ accountId: 1, transactions: [{ ...valid, date: '2026-02-30' }] }).success).toBe(false)
    expect(importSchema.safeParse({ accountId: 1, transactions: [{ ...valid, amount: 9_999_999_999.99 }] }).success).toBe(true)
  })
})

describe('transaction filter validation', () => {
  it('trims and accepts description searches', () => {
    const result = transactionFiltersSchema.parse({ description: '  Coffee Shop  ' })
    expect(result.description).toBe('Coffee Shop')
  })

  it('rejects overlong description searches', () => {
    expect(transactionFiltersSchema.safeParse({ description: 'x'.repeat(201) }).success).toBe(false)
  })
})

describe('transaction split validation', () => {
  it('accepts categorized allocation parts', () => {
    expect(transactionSplitsSchema.safeParse({
      parts: [
        { id: 1, amount: -100, categoryId: 2, description: 'Food' },
        { amount: -100, categoryId: 3, description: 'Clothing' }
      ]
    }).success).toBe(true)
  })

  it('rejects zero-value parts and more than two decimal places', () => {
    expect(transactionSplitsSchema.safeParse({ parts: [{ amount: 0, categoryId: 2 }] }).success).toBe(false)
    expect(transactionSplitsSchema.safeParse({ parts: [{ amount: -10.005, categoryId: 2 }] }).success).toBe(false)
  })
})

describe('transaction update validation', () => {
  it('accepts a valid date-only update', () => {
    expect(transactionUpdateSchema.safeParse({ date: '2026-08-15' }).success).toBe(true)
  })

  it('rejects invalid dates and empty updates', () => {
    expect(transactionUpdateSchema.safeParse({ date: 'August 15' }).success).toBe(false)
    expect(transactionUpdateSchema.safeParse({}).success).toBe(false)
  })

  it('accepts account and amount corrections but rejects zero amounts', () => {
    expect(transactionUpdateSchema.safeParse({ accountId: 2, amount: -18.25 }).success).toBe(true)
    expect(transactionUpdateSchema.safeParse({ amount: 0 }).success).toBe(false)
  })
})

describe('category validation', () => {
  it('accepts an explicit cash-flow exclusion setting', () => {
    expect(categorySchema.safeParse({ name: 'Transfer', excludeFromCashFlow: true }).success).toBe(true)
  })

  it('defaults categories to included in cash-flow totals', () => {
    const result = categorySchema.safeParse({ name: 'Groceries' })
    expect(result.success && result.data.excludeFromCashFlow).toBe(false)
  })
})
