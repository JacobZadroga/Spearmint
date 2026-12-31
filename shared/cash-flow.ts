export interface CashFlowItem {
  amount: number
  excludeFromCashFlow: boolean
}

export interface CategorizedCashFlowItem extends CashFlowItem {
  category: string
}

export interface CashFlowTotals {
  income: number
  expenses: number
  net: number
}

export interface CashFlowCategory {
  name: string
  amount: number
  percentage: number
}

export interface CashFlowOptions {
  includeExcluded?: boolean
}

export function cashFlowTotals(items: CashFlowItem[], options: CashFlowOptions = {}): CashFlowTotals {
  let income = 0
  let expenses = 0

  for (const item of items) {
    if (item.excludeFromCashFlow && !options.includeExcluded) continue
    if (item.amount > 0) income += item.amount
    if (item.amount < 0) expenses += Math.abs(item.amount)
  }

  return { income, expenses, net: income - expenses }
}

export function cashFlowBreakdown(
  items: CategorizedCashFlowItem[],
  direction: 'income' | 'expense',
  options: CashFlowOptions = {}
): CashFlowCategory[] {
  const totals = new Map<string, number>()
  const matchesDirection = direction === 'income'
    ? (amount: number) => amount > 0
    : (amount: number) => amount < 0

  for (const item of items) {
    if ((item.excludeFromCashFlow && !options.includeExcluded) || !matchesDirection(item.amount)) continue
    totals.set(item.category, (totals.get(item.category) ?? 0) + Math.abs(item.amount))
  }

  const grandTotal = [...totals.values()].reduce((sum, amount) => sum + amount, 0)
  return [...totals.entries()]
    .map(([name, amount]) => ({
      name,
      amount,
      percentage: grandTotal ? amount / grandTotal * 100 : 0
    }))
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name))
}
