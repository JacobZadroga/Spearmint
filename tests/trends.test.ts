import { describe, expect, it } from 'vitest'
import { alignComparisonPoints, calendarComparisonRange, chartViewRange, previousRange, periodChange } from '../shared/trends'
import type { TrendPoint } from '../shared/trends'
import { trendFiltersSchema } from '../server/utils/validation'

describe('trend controls and period comparisons', () => {
  const point = (date: string, expenses = 0): TrendPoint => ({ startDate: date, endDate: date, income: 0, expenses, net: -expenses, transactionCount: 0, categories: {} })
  it('compares complete calendar months across years and leap days', () => {
    expect(calendarComparisonRange('month', '2025-01-01', '2025-01-31')).toEqual({ startDate: '2024-12-01', endDate: '2024-12-31', granularity: 'day' })
    expect(calendarComparisonRange('month', '2024-03-01', '2024-03-31')).toEqual({ startDate: '2024-02-01', endDate: '2024-02-29', granularity: 'day' })
    expect(calendarComparisonRange('year', '2023-03-01', '2024-02-29')).toEqual({ startDate: '2022-03-01', endDate: '2023-02-28', granularity: 'month' })
    expect(calendarComparisonRange('year', '2025-10-01', '2026-09-17')).toEqual({ startDate: '2024-10-01', endDate: '2025-09-17', granularity: 'month' })
  })
  it('aligns days by number and leaves absent days as gaps rather than zeroes', () => {
    const previous = [point('2024-02-28', 15), point('2024-02-29', 20)]
    expect(alignComparisonPoints('month', [point('2024-03-28'), point('2024-03-29'), point('2024-03-30'), point('2024-03-31')], previous)).toEqual([previous[0], previous[1], null, null])
  })
  it('aligns the same calendar months across a year boundary', () => {
    const previous = [point('2024-12-01', 50), point('2025-01-01', 100)]
    expect(alignComparisonPoints('year', [point('2025-12-01'), point('2026-01-01')], previous)).toEqual(previous)
    expect(alignComparisonPoints('year', [point('2026-01-01')], [])).toEqual([null])
  })
  it('shows exactly twelve calendar months through today across a year boundary', () => {
    expect(chartViewRange('year', '2026-09-17')).toEqual({ startDate: '2025-10-01', endDate: '2026-09-17', granularity: 'month' })
    expect(chartViewRange('year', '2026-01-31')).toEqual({ startDate: '2025-02-01', endDate: '2026-01-31', granularity: 'month' })
  })
  it('includes every day of a selected month, including leap days', () => {
    expect(chartViewRange('month', '2024-02-01')).toEqual({ startDate: '2024-02-01', endDate: '2024-02-29', granularity: 'day' })
    expect(chartViewRange('month', '2025-02-01')).toEqual({ startDate: '2025-02-01', endDate: '2025-02-28', granularity: 'day' })
    expect(chartViewRange('month', '2025-12-01')).toEqual({ startDate: '2025-12-01', endDate: '2025-12-31', granularity: 'day' })
  })
  it('uses an immediately preceding equal-length period across years and leap days', () => {
    expect(previousRange('2025-01-01', '2025-01-31')).toEqual({ startDate: '2024-12-01', endDate: '2024-12-31' })
    expect(previousRange('2024-03-01', '2024-03-01')).toEqual({ startDate: '2024-02-29', endDate: '2024-02-29' })
  })
  it('avoids infinite percentages when the previous period is zero', () => {
    expect(periodChange(25, 0)).toEqual({ absolute: 25, percentage: null })
    expect(periodChange(0, 0)).toEqual({ absolute: 0, percentage: null })
    expect(periodChange(75, 100)).toEqual({ absolute: -25, percentage: -25 })
    expect(periodChange(-25, -50)).toEqual({ absolute: 25, percentage: 50 })
  })
  it('parses bookmarked controls and rejects invalid dates, ranges and booleans', () => {
    const valid = { startDate: '2024-02-29', endDate: '2024-03-03', accountIds: '1,2', categoryIds: '3', includeExcluded: 'false', granularity: 'week' }
    expect(trendFiltersSchema.parse(valid)).toEqual({ ...valid, accountIds: [1, 2], categoryIds: [3], includeExcluded: false })
    for (const change of [{ startDate: '2024-02-30' }, { startDate: '2024-03-04' }, { includeExcluded: 'yes' }, { accountIds: '-1' }, { endDate: '2040-01-01' }]) {
      expect(trendFiltersSchema.safeParse({ ...valid, ...change }).success).toBe(false)
    }
  })
})
