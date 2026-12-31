import type { TransactionFilters } from '#shared/types'
import type { FinanceReaders } from './finance-readers'
import { useDatabase } from './db'
import { findAccounts, findBalances, findTransactions, findTransaction, findTransactionSplits } from './repository'

interface AggregateRow {
  income: string
  expenses: string
  net: string
  transaction_count: string
  allocation_count: string
  category_id: number
  category: string
  month: string
}

function aggregateTotals(row?: AggregateRow) {
  return {
    income: Number(row?.income ?? 0) / 100, expenses: Number(row?.expenses ?? 0) / 100, net: Number(row?.net ?? 0) / 100,
    transactionCount: Number(row?.transaction_count ?? 0), allocationCount: Number(row?.allocation_count ?? 0)
  }
}

async function readAggregates(filters: TransactionFilters, includeExcluded: boolean, grouping: 'none' | 'category' | 'month') {
  const conditions: string[] = []
  const values: unknown[] = []
  const add = (sql: string, value: unknown) => {
    values.push(value)
    conditions.push(sql.replace('?', `$${values.length}`))
  }
  if (filters.description) add("instr(lower(COALESCE(td.description, '')), lower(?)) > 0", filters.description)
  if (filters.accountId) add('t.account_id = ?', filters.accountId)
  if (filters.categoryId) add('td.category_id = ?', filters.categoryId)
  if (filters.startDate) add('t.date >= ?', filters.startDate)
  if (filters.endDate) add('t.date <= ?', filters.endDate)
  if (!includeExcluded) conditions.push('NOT c.exclude_from_cash_flow')
  const groupSelect = {
    none: '', category: 'c.id AS category_id, c.name AS category,', month: "substr(t.date, 1, 7) AS month,"
  }[grouping]
  const groupOrder = {
    none: '', category: 'GROUP BY c.id, c.name ORDER BY expenses DESC, c.name',
    month: 'GROUP BY month ORDER BY month DESC LIMIT 121'
  }[grouping]
  const result = await useDatabase().query<AggregateRow>(`
    SELECT ${groupSelect}
      COALESCE(SUM(CASE WHEN td.amount > 0 THEN td.amount ELSE 0 END), 0) AS income,
      COALESCE(-SUM(CASE WHEN td.amount < 0 THEN td.amount ELSE 0 END), 0) AS expenses,
      COALESCE(SUM(td.amount), 0) AS net,
      COUNT(DISTINCT t.id) AS transaction_count,
      COUNT(*) AS allocation_count
    FROM transactiondetails td
    JOIN transactions t ON t.id = td.transaction_id
    JOIN category c ON c.id = td.category_id
    ${conditions.length ? `WHERE ${conditions.join(' AND ')}` : ''}
    ${groupOrder}
  `, values)
  return result.rows
}

export const financeReaders: FinanceReaders = {
  accounts: findAccounts,
  balances: findBalances,
  search: (filters, limit, offset) => findTransactions(filters, undefined, { limit, offset }),
  transaction: findTransaction,
  splits: findTransactionSplits,
  similar: async (transactionId, limit) => {
    const source = await findTransaction(transactionId)
    if (!source?.description.trim()) return []
    return findTransactions({ description: source.description.trim() }, undefined, { limit, excludeUncategorized: true, excludeId: transactionId })
  },
  cashFlow: async (filters, includeExcluded) => aggregateTotals((await readAggregates(filters, includeExcluded, 'none'))[0]),
  categorySpending: async (filters, includeExcluded) => (await readAggregates(filters, includeExcluded, 'category'))
    .map(row => ({ categoryId: row.category_id, category: row.category, ...aggregateTotals(row) })),
  monthlyCashFlow: async (filters, includeExcluded) => {
    const rows = await readAggregates(filters, includeExcluded, 'month')
    return { months: rows.slice(0, 120).reverse().map(row => ({ month: row.month, ...aggregateTotals(row) })), hasMore: rows.length > 120 }
  },
  categorizationStatus: async () => {
    const result = await useDatabase().query<{
      categorized: string, uncategorized: string, suggested: string, no_suggestion: string, awaiting_ai: string
    }>(`
      SELECT
        SUM(CASE WHEN lower(c.name) <> 'uncategorized' THEN 1 ELSE 0 END) AS categorized,
        SUM(CASE WHEN lower(c.name) = 'uncategorized' THEN 1 ELSE 0 END) AS uncategorized,
        SUM(CASE WHEN lower(c.name) = 'uncategorized' AND EXISTS (
          SELECT 1 FROM category_suggestion cs WHERE cs.transaction_detail_id = td.id
            AND cs.status = 'pending' AND cs.suggested_category_id IS NOT NULL
        ) THEN 1 ELSE 0 END) AS suggested,
        SUM(CASE WHEN lower(c.name) = 'uncategorized' AND EXISTS (
          SELECT 1 FROM category_suggestion cs WHERE cs.transaction_detail_id = td.id
            AND cs.status = 'pending' AND cs.suggested_category_id IS NULL
        ) THEN 1 ELSE 0 END) AS no_suggestion,
        SUM(CASE WHEN lower(c.name) = 'uncategorized' AND NOT EXISTS (
          SELECT 1 FROM category_suggestion cs WHERE cs.transaction_detail_id = td.id AND cs.status = 'pending'
        ) THEN 1 ELSE 0 END) AS awaiting_ai
      FROM transactiondetails td JOIN category c ON c.id = td.category_id
    `)
    const row = result.rows[0]!
    return {
      categorized: Number(row.categorized), uncategorized: Number(row.uncategorized),
      suggested: Number(row.suggested), noSuggestion: Number(row.no_suggestion), awaitingAi: Number(row.awaiting_ai)
    }
  }
}
