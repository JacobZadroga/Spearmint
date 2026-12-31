import { describe, expect, it } from 'vitest'
import { cashFlowBreakdown, cashFlowTotals } from '../shared/cash-flow'

describe('cash-flow totals', () => {
  it('keeps transfers out of income, expenses, and net', () => {
    expect(cashFlowTotals([
      { amount: 2_000, excludeFromCashFlow: false },
      { amount: -800, excludeFromCashFlow: false },
      { amount: -500, excludeFromCashFlow: true },
      { amount: 500, excludeFromCashFlow: true }
    ])).toEqual({ income: 2_000, expenses: 800, net: 1_200 })
  })

  it('includes an excluded category when it is explicitly requested', () => {
    const transfers = [
      { category: 'Transfer', amount: -500, excludeFromCashFlow: true },
      { category: 'Transfer', amount: 475, excludeFromCashFlow: true }
    ]

    expect(cashFlowTotals(transfers, { includeExcluded: true }))
      .toEqual({ income: 475, expenses: 500, net: -25 })
    expect(cashFlowBreakdown(transfers, 'income', { includeExcluded: true }))
      .toEqual([{ name: 'Transfer', amount: 475, percentage: 100 }])
    expect(cashFlowBreakdown(transfers, 'expense', { includeExcluded: true }))
      .toEqual([{ name: 'Transfer', amount: 500, percentage: 100 }])
  })

  it('builds separate income and expense category breakdowns', () => {
    const items = [
      { category: 'Salary', amount: 2_000, excludeFromCashFlow: false },
      { category: 'Interest', amount: 50, excludeFromCashFlow: false },
      { category: 'Food', amount: -100, excludeFromCashFlow: false },
      { category: 'Transfer', amount: 500, excludeFromCashFlow: true }
    ]

    expect(cashFlowBreakdown(items, 'income')).toEqual([
      { name: 'Salary', amount: 2_000, percentage: 2_000 / 2_050 * 100 },
      { name: 'Interest', amount: 50, percentage: 50 / 2_050 * 100 }
    ])
    expect(cashFlowBreakdown(items, 'expense')).toEqual([
      { name: 'Food', amount: 100, percentage: 100 }
    ])
  })
})
