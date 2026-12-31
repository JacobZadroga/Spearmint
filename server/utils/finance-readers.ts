import { z } from 'zod'
import type { Account, AccountBalance, Transaction, TransactionFilters, TransactionSplitSummary } from '#shared/types'

const id = z.number().int().positive()

export const financeFiltersSchema = z.object({
  description: z.string().trim().min(1).max(200).optional(),
  accountId: id.optional(),
  categoryId: id.optional(),
  startDate: z.iso.date().optional(),
  endDate: z.iso.date().optional()
}).refine(input => !input.startDate || !input.endDate || input.startDate <= input.endDate, 'Start date must not follow end date.')

export interface FinanceTotals {
  income: number
  expenses: number
  net: number
  transactionCount: number
  allocationCount: number
}

export interface CategorizationStatus {
  categorized: number
  uncategorized: number
  suggested: number
  noSuggestion: number
  awaitingAi: number
}

export interface FinanceReaders {
  accounts: () => Promise<Account[]>
  balances: () => Promise<AccountBalance[]>
  search: (filters: TransactionFilters, limit: number, offset: number) => Promise<Transaction[]>
  transaction: (id: number) => Promise<Transaction | null>
  splits: (id: number) => Promise<TransactionSplitSummary | null>
  similar: (transactionId: number, limit: number) => Promise<Transaction[]>
  cashFlow: (filters: TransactionFilters, includeExcluded: boolean) => Promise<FinanceTotals>
  categorySpending: (filters: TransactionFilters, includeExcluded: boolean) => Promise<Array<FinanceTotals & { categoryId: number, category: string }>>
  monthlyCashFlow: (filters: TransactionFilters, includeExcluded: boolean) => Promise<{ months: Array<FinanceTotals & { month: string }>, hasMore: boolean }>
  categorizationStatus: () => Promise<CategorizationStatus>
}
