import { describe, expect, it } from 'vitest'
import { dashboardRanges } from '../shared/dashboard'
import { getDashboard } from '../server/utils/dashboard'
import { SpearmintDatabase, setDatabaseForTests } from '../server/utils/db'
import { migrateDatabase } from '../server/utils/database-migrations'
import { createWealthPosition } from '../server/utils/wealth-repository'

describe('dashboard', () => {
  it('selects six calendar months across a year boundary', () => {
    expect(dashboardRanges('2026-01-10')).toEqual({ startDate: '2026-01-01', historyStart: '2025-08-01' })
  })
  it('counts split cash flow once, excludes transfers, and keeps wealth separate', async () => {
    const db = new SpearmintDatabase(':memory:')
    setDatabaseForTests(db)
    try {
      await migrateDatabase(db)
      db.exec("INSERT INTO account (id, name, type) VALUES (1, 'Checking', 'Checking'); INSERT INTO transactions (id, date, account_id) VALUES (1, '2026-01-03', 1), (2, '2026-01-04', 1), (3, '2026-01-05', 1), (4, '2026-01-30', 1); INSERT INTO transactiondetails (transaction_id, amount, category_id) VALUES (1, 100000, 2), (2, -20000, 4), (2, -10000, 5), (3, -50000, 12), (4, -90000, 4);")
      await createWealthPosition({ name: 'Home', type: 'Real estate', notes: '', date: '2026-01-01', valueCents: 20_000_000 }, db)
      const report = await getDashboard('2026-01-10')
      expect(report.current).toMatchObject({ income: 1000, expenses: 300, net: 700, transactionCount: 2 })
      expect(report.savingsRate).toBe(70)
      expect(report.history).toHaveLength(6)
      expect(report.categories.map(c => c.current)).toEqual([200, 100])
      expect(report.recent).toHaveLength(4)
      expect(report.wealth.netWorthCents).toBe(20_000_000)
      expect(report.ledger.balance).toBe(-700)
    } finally { setDatabaseForTests(undefined); db.close() }
  })
})
