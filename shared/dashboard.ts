import type { Transaction } from './types'
import type { TrendReport, TrendPoint } from './trends'

export interface DashboardReport {
  asOf: string
  startDate: string
  current: TrendReport['current']
  previous: TrendReport['previous']
  previousRange: TrendReport['previousRange']
  savingsRate: number | null
  categories: TrendReport['categories']
  history: TrendPoint[]
  recent: Transaction[]
  ledger: { balance: number, accountCount: number }
  wealth: { assetsCents: number, liabilitiesCents: number, netWorthCents: number, valuedCount: number, unvaluedCount: number }
  review: { uncategorized: number, aiAssigned: number }
}

export function dashboardRanges(asOf: string) {
  const startDate = asOf.slice(0, 7) + '-01'
  const date = new Date(startDate + 'T00:00:00Z')
  date.setUTCMonth(date.getUTCMonth() - 5)
  return { startDate, historyStart: date.toISOString().slice(0, 10) }
}
