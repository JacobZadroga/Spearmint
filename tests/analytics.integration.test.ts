import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import type { TrendFilters } from '../shared/trends'
import { amountToCents } from '../shared/splits'
import { SpearmintDatabase, setDatabaseForTests } from '../server/utils/db'
import { migrateDatabase } from '../server/utils/database-migrations'
import { spendingTrends } from '../server/utils/analytics'
import { findTransactions } from '../server/utils/repository'

describe('SQLite spending analytics', () => {
  const database = new SpearmintDatabase(':memory:')
  const base: TrendFilters = { startDate: '2024-12-30', endDate: '2025-01-03', granularity: 'day', accountIds: [], categoryIds: [], includeExcluded: false }
  let accountId: number
  let otherAccountId: number
  let groceryId: number
  let diningId: number
  let transferId: number

  async function transaction(date: string, parts: { categoryId: number, amount: number }[], account = accountId) {
    const result = await database.query<{ id: number }>('INSERT INTO transactions(date,account_id) VALUES($1,$2) RETURNING id', [date, account])
    for (const part of parts) {
      await database.query('INSERT INTO transactiondetails(transaction_id,amount,category_id,description) VALUES($1,$2,$3,$4)', [result.rows[0]!.id, amountToCents(part.amount), part.categoryId, 'Test allocation'])
    }
  }

  beforeAll(async () => {
    setDatabaseForTests(database)
    await migrateDatabase(database)
  })

  beforeEach(async () => {
    database.exec('DELETE FROM transactiondetails; DELETE FROM transactions; DELETE FROM account;')
    const accounts = await database.query<{ id: number }>("INSERT INTO account(name,type) VALUES('Checking','Checking'),('Savings','Savings') RETURNING id")
    accountId = accounts.rows[0]!.id
    otherAccountId = accounts.rows[1]!.id
    const categories = await database.query<{ id: number, name: string }>('SELECT id,name FROM category')
    groceryId = categories.rows.find(item => item.name === 'Groceries')!.id
    diningId = categories.rows.find(item => item.name === 'Dining')!.id
    transferId = categories.rows.find(item => item.name === 'Transfer')!.id
  })

  afterAll(() => {
    setDatabaseForTests()
    database.close()
  })

  it('zero-fills days across the year boundary and counts split parents once', async () => {
    await transaction('2024-12-31', [{ categoryId: groceryId, amount: -30 }, { categoryId: diningId, amount: -20 }])
    await transaction('2025-01-02', [{ categoryId: groceryId, amount: 5 }])
    const report = await spendingTrends(base)
    expect(report.points.map(point => point.startDate)).toEqual(['2024-12-30', '2024-12-31', '2025-01-01', '2025-01-02', '2025-01-03'])
    expect(report.current).toEqual({ income: 5, expenses: 50, net: -45, transactionCount: 2 })
    expect(report.points[1]!.categories).toEqual({ [groceryId]: 30, [diningId]: 20 })
    expect(report.points[2]!.expenses).toBe(0)
    expect(report.categories.find(category => category.id === groceryId)!.current).toBe(30)
    expect(report.previous.expenses).toBe(0)
  })

  it('clips weekly and monthly intervals at the requested dates', async () => {
    const weekly = await spendingTrends({ ...base, endDate: '2025-01-07', granularity: 'week' })
    expect(weekly.points.map(point => [point.startDate, point.endDate])).toEqual([['2024-12-30', '2025-01-05'], ['2025-01-06', '2025-01-07']])
    const monthly = await spendingTrends({ ...base, granularity: 'month' })
    expect(monthly.points.map(point => [point.startDate, point.endDate])).toEqual([['2024-12-30', '2024-12-31'], ['2025-01-01', '2025-01-03']])
  })

  it('handles leap-day intervals and an entirely empty period', async () => {
    const report = await spendingTrends({ ...base, startDate: '2024-02-28', endDate: '2024-03-01' })
    expect(report.points.map(point => point.startDate)).toEqual(['2024-02-28', '2024-02-29', '2024-03-01'])
    expect(report.points.every(point => point.income === 0 && point.expenses === 0 && point.transactionCount === 0)).toBe(true)
  })

  it('keeps income and refunds separate from spending and honors exclusions', async () => {
    await transaction('2025-01-01', [{ categoryId: groceryId, amount: -10 }, { categoryId: groceryId, amount: 2.5 }])
    await transaction('2025-01-02', [{ categoryId: transferId, amount: -100 }])
    await transaction('2025-01-02', [{ categoryId: diningId, amount: -40 }], otherAccountId)
    const filtered = { ...base, accountIds: [accountId], categoryIds: [groceryId, transferId] }
    expect((await spendingTrends(filtered)).current).toEqual({ income: 2.5, expenses: 10, net: -7.5, transactionCount: 1 })
    expect((await spendingTrends({ ...filtered, includeExcluded: true })).current.expenses).toBe(110)
    expect((await spendingTrends({ ...base, categoryIds: [diningId] })).current.expenses).toBe(40)
  })

  it('compares the preceding equal-length period and includes prior-only categories', async () => {
    await transaction('2024-12-25', [{ categoryId: diningId, amount: -80 }])
    await transaction('2024-12-29', [{ categoryId: groceryId, amount: -20 }])
    await transaction('2024-12-30', [{ categoryId: groceryId, amount: -30 }])
    const report = await spendingTrends(base)
    expect(report.previousRange).toEqual({ startDate: '2024-12-25', endDate: '2024-12-29' })
    expect(report.previous.expenses).toBe(100)
    expect(report.categories.find(category => category.id === diningId)).toMatchObject({ current: 0, previous: 80 })
  })

  it('reconciles every series and category to its supporting allocations', async () => {
    await transaction('2024-12-31', [{ categoryId: groceryId, amount: -0.1 }, { categoryId: diningId, amount: -0.2 }])
    await transaction('2025-01-02', [{ categoryId: groceryId, amount: 4.25 }])
    const report = await spendingTrends(base)
    for (const point of report.points) {
      for (const direction of ['income', 'expense'] as const) {
        const rows = await findTransactions({ startDate: point.startDate, endDate: point.endDate }, { ...base, direction })
        const total = rows.reduce((sum, row) => sum + Math.round(Math.abs(row.amount) * 100), 0) / 100
        expect(total).toBe(direction === 'income' ? point.income : point.expenses)
      }
      const rows = await findTransactions({ startDate: point.startDate, endDate: point.endDate }, base)
      expect(new Set(rows.map(row => row.transactionId)).size).toBe(point.transactionCount)
      for (const category of report.categories) {
        const allocations = await findTransactions({ startDate: point.startDate, endDate: point.endDate }, { ...base, direction: 'expense', categoryIds: [category.id] })
        expect(allocations.reduce((sum, row) => sum + Math.round(-row.amount * 100), 0) / 100).toBe(point.categories[category.id] ?? 0)
      }
    }
    expect(report.current.expenses).toBe(0.3)
  })

  it('returns complete drill-downs beyond the search screen limit', async () => {
    database.exec(`
      WITH RECURSIVE counter(x) AS (VALUES(1) UNION ALL SELECT x + 1 FROM counter WHERE x < 1001)
      INSERT INTO transactions(date,account_id) SELECT '2025-01-01', ${accountId} FROM counter;
    `)
    await database.query('INSERT INTO transactiondetails(transaction_id,amount,category_id) SELECT id,-100,$1 FROM transactions', [groceryId])
    const report = await spendingTrends(base)
    const rows = await findTransactions({ startDate: base.startDate, endDate: base.endDate }, { ...base, direction: 'expense' })
    expect(rows.length).toBe(1001)
    expect(report.current.expenses).toBe(1001)
  })
})
