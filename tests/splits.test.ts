import { describe, expect, it } from 'vitest'
import { splitAmountsError, splitTotal } from '../shared/splits'

describe('split transaction totals', () => {
  it('preserves an expense total across multiple categories', () => {
    expect(splitTotal([-100, -100])).toBe(-200)
    expect(splitAmountsError(-200, [-100, -100])).toBeNull()
  })

  it('rejects allocations that do not match the original total', () => {
    expect(splitAmountsError(-200, [-100, -90])).toContain('add up')
  })

  it('rejects allocations that reverse the transaction direction', () => {
    expect(splitAmountsError(-200, [-250, 50])).toContain('same positive or negative direction')
  })

  it('uses cents when adding decimal allocations', () => {
    expect(splitTotal([-33.33, -66.67])).toBe(-100)
    expect(splitAmountsError(-100, [-33.33, -66.67])).toBeNull()
  })
})
