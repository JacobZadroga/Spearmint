import { describe, expect, it } from 'vitest'
import { SpearmintDatabase } from '../server/utils/db'
import { migrateDatabase } from '../server/utils/database-migrations'
import { createWealthPosition, getWealthOverview, listWealthValuations, saveWealthValuation, updateWealthPosition } from '../server/utils/wealth-repository'
import { wealthCreateSchema, wealthValuationSchema } from '../server/utils/wealth-validation'

describe('manual wealth tracking', () => {
  it('preserves historical valuations, replaces same-day corrections, and subtracts debts', async () => {
    const db = new SpearmintDatabase(':memory:')
    try {
      await migrateDatabase(db)
      const home = await createWealthPosition({ name: 'House', type: 'Real estate', notes: '', date: '2026-01-01', valueCents: 30_000_000 }, db)
      const loan = await createWealthPosition({ name: 'Mortgage', type: 'Mortgage', notes: '', date: '2026-01-01', valueCents: 20_000_000 }, db)
      await saveWealthValuation(home, { date: '2026-02-01', valueCents: 31_000_000 }, db)
      await saveWealthValuation(home, { date: '2026-02-01', valueCents: 32_000_000 }, db)
      await saveWealthValuation(loan, { date: '2026-02-01', valueCents: 19_000_000 }, db)
      expect(await getWealthOverview('2026-01-31', db)).toMatchObject({ assetsCents: 30_000_000, liabilitiesCents: 20_000_000, netWorthCents: 10_000_000 })
      expect(await getWealthOverview('2026-02-01', db)).toMatchObject({ assetsCents: 32_000_000, liabilitiesCents: 19_000_000, netWorthCents: 13_000_000 })
      expect(await listWealthValuations(home, db)).toHaveLength(2)
      expect(await getWealthOverview('2025-12-31', db)).toMatchObject({ netWorthCents: 0, unvaluedCount: 2 })
      expect(await saveWealthValuation(9999, { date: '2026-02-01', valueCents: 0 }, db)).toBe(false)
      expect(await updateWealthPosition(home, { name: 'House', type: 'Mortgage', notes: '' }, db)).toBe(false)
      await saveWealthValuation(loan, { date: '2026-03-01', valueCents: 0 }, db)
      expect(await getWealthOverview('2026-03-01', db)).toMatchObject({ liabilitiesCents: 0, netWorthCents: 32_000_000 })
      await migrateDatabase(db)
      expect(await listWealthValuations(home, db)).toHaveLength(2)
    } finally { db.close() }
  })
  it('rejects negative, fractional-cent, or invalid date inputs', () => {
    expect(wealthValuationSchema.safeParse({ date: '2026-02-30', valueCents: 10 }).success).toBe(false)
    expect(wealthValuationSchema.safeParse({ date: '2026-01-01', valueCents: -1 }).success).toBe(false)
    expect(wealthValuationSchema.safeParse({ date: '2026-01-01', valueCents: 1.5 }).success).toBe(false)
    expect(wealthCreateSchema.safeParse({ name: 'House', type: 'Unknown', date: '2026-01-01', valueCents: 0 }).success).toBe(false)
  })
})
