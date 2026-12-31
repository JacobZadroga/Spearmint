import type { Granularity, TrendFilters, TrendReport, TrendPoint } from '#shared/trends'
import { previousRange, shiftDate } from '#shared/trends'
import { useDatabase } from './db'

interface AllocationRow {
  transaction_id: number
  date: string
  amount: number
  category_id: number
  category: string
}

interface Interval { key: string, startDate: string, endDate: string }

function periodStart(date: string, granularity: Granularity): string {
  if (granularity === 'day') return date
  const value = new Date(`${date}T00:00:00Z`)
  if (granularity === 'week') value.setUTCDate(value.getUTCDate() - ((value.getUTCDay() + 6) % 7))
  else value.setUTCDate(1)
  return value.toISOString().slice(0, 10)
}

function nextPeriod(date: string, granularity: Granularity): string {
  const value = new Date(`${date}T00:00:00Z`)
  if (granularity === 'day') value.setUTCDate(value.getUTCDate() + 1)
  else if (granularity === 'week') value.setUTCDate(value.getUTCDate() + 7)
  else value.setUTCMonth(value.getUTCMonth() + 1)
  return value.toISOString().slice(0, 10)
}

function intervals(startDate: string, endDate: string, granularity: Granularity): Interval[] {
  const result: Interval[] = []
  for (let key = periodStart(startDate, granularity); key <= endDate; key = nextPeriod(key, granularity)) {
    const naturalEnd = shiftDate(nextPeriod(key, granularity), -1)
    result.push({ key, startDate: key < startDate ? startDate : key, endDate: naturalEnd > endDate ? endDate : naturalEnd })
  }
  return result
}

function addMoney(a: number, b: number): number {
  return (Math.round(a * 100) + Math.round(b * 100)) / 100
}

export async function spendingTrends(filters: TrendFilters): Promise<TrendReport> {
  const previous = previousRange(filters.startDate, filters.endDate)
  const conditions = ['t.date BETWEEN $1 AND $2']
  const values: unknown[] = [previous.startDate, filters.endDate]
  const addIds = (column: string, ids: number[]) => {
    if (!ids.length) return
    const placeholders = ids.map((id) => {
      values.push(id)
      return `$${values.length}`
    })
    conditions.push(`${column} IN (${placeholders.join(', ')})`)
  }
  addIds('t.account_id', filters.accountIds)
  addIds('c.id', filters.categoryIds)
  if (!filters.includeExcluded) conditions.push('NOT c.exclude_from_cash_flow')

  const result = await useDatabase().query<AllocationRow>(`
    SELECT t.id AS transaction_id, t.date, td.amount, c.id AS category_id, c.name AS category
    FROM transactions t
    JOIN transactiondetails td ON td.transaction_id = t.id
    JOIN category c ON c.id = td.category_id
    WHERE ${conditions.join(' AND ')}
    ORDER BY t.date, t.id, td.id
  `, values)

  const buildPoints = (startDate: string, endDate: string): TrendPoint[] => intervals(startDate, endDate, filters.granularity).map((interval) => {
    const rows = result.rows.filter(row => row.date >= interval.startDate && row.date <= interval.endDate)
    const transactions = new Set<number>()
    const categoryCents: Record<string, number> = {}
    let incomeCents = 0
    let expenseCents = 0
    let netCents = 0
    for (const row of rows) {
      transactions.add(row.transaction_id)
      netCents += row.amount
      if (row.amount > 0) incomeCents += row.amount
      if (row.amount < 0) {
        expenseCents -= row.amount
        categoryCents[row.category_id] = (categoryCents[row.category_id] ?? 0) - row.amount
      }
    }
    return {
      startDate: interval.startDate,
      endDate: interval.endDate,
      income: incomeCents / 100,
      expenses: expenseCents / 100,
      net: netCents / 100,
      transactionCount: transactions.size,
      categories: Object.fromEntries(Object.entries(categoryCents).map(([id, cents]) => [id, cents / 100]))
    }
  })

  const current = buildPoints(filters.startDate, filters.endDate)
  const prior = buildPoints(previous.startDate, previous.endDate)
  const totals = (items: TrendPoint[]) => items.reduce((sum, point) => ({
    income: addMoney(sum.income, point.income),
    expenses: addMoney(sum.expenses, point.expenses),
    net: addMoney(sum.net, point.net),
    transactionCount: sum.transactionCount + point.transactionCount
  }), { income: 0, expenses: 0, net: 0, transactionCount: 0 })
  const categorySum = (items: TrendPoint[], id: number) => items.reduce((sum, point) => addMoney(sum, point.categories[id] ?? 0), 0)
  const names = new Map(result.rows.filter(row => row.amount < 0).map(row => [row.category_id, row.category]))

  return {
    points: current,
    current: totals(current),
    previous: totals(prior),
    previousRange: previous,
    categories: [...names].map(([id, name]) => ({
      id,
      name,
      current: categorySum(current, id),
      previous: categorySum(prior, id)
    })).sort((a, b) => b.current - a.current || a.name.localeCompare(b.name))
  }
}
