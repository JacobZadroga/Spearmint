import { dashboardRanges, type DashboardReport } from '#shared/dashboard'
import { spendingTrends } from './analytics'
import { financeReaders } from './agent-repository'
import { findBalances, findTransactions } from './repository'
import { getWealthOverview } from './wealth-repository'

export async function getDashboard(asOf: string): Promise<DashboardReport> {
  const { startDate, historyStart } = dashboardRanges(asOf)
  const base = { endDate: asOf, granularity: 'month' as const, accountIds: [], categoryIds: [], includeExcluded: false }
  const [month, history, recent, balances, wealth, review] = await Promise.all([
    spendingTrends({ ...base, startDate }),
    spendingTrends({ ...base, startDate: historyStart }),
    findTransactions({ endDate: asOf }, undefined, { limit: 6 }),
    findBalances(),
    getWealthOverview(asOf),
    financeReaders.categorizationStatus()
  ])
  return {
    asOf, startDate, current: month.current, previous: month.previous, previousRange: month.previousRange,
    savingsRate: month.current.income > 0 ? month.current.net / month.current.income * 100 : null,
    categories: month.categories.filter(category => category.current > 0).slice(0, 5),
    history: history.points,
    recent,
    ledger: { balance: balances.reduce((sum, item) => sum + Math.round(item.balance * 100), 0) / 100, accountCount: balances.length },
    wealth: { assetsCents: wealth.assetsCents, liabilitiesCents: wealth.liabilitiesCents, netWorthCents: wealth.netWorthCents, valuedCount: wealth.positions.length - wealth.unvaluedCount, unvaluedCount: wealth.unvaluedCount },
    review: { uncategorized: review.uncategorized, aiAssigned: review.suggested }
  }
}
