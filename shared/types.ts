export const ACCOUNT_TYPES = [
  'Checking',
  'Savings',
  'Credit Card',
  'Investment',
  'Loan',
  'Cash',
  'Other'
] as const

export type AccountType = typeof ACCOUNT_TYPES[number]

export interface Account {
  id: number
  name: string
  type: AccountType
}

export interface Category {
  id: number
  name: string
  excludeFromCashFlow: boolean
}

export interface Tag {
  id: number
  name: string
}

export interface Transaction {
  id: number
  transactionId: number
  date: string
  accountId: number
  account: string
  amount: number
  description: string
  categoryId: number
  category: string
  categorySuggestion: CategorySuggestion | null
  excludeFromCashFlow: boolean
  splitCount: number
  tags?: Tag[]
}

export interface AccountBalance extends Account {
  balance: number
}

export interface TransactionFilters {
  description?: string
  accountId?: number | string
  categoryId?: number | string
  tagId?: number | string
  startDate?: string
  endDate?: string
}

export interface CategorySuggestion {
  id: number
  categoryId: number | null
  categoryName: string | null
  reason: string
  confidence: 'high' | 'medium' | 'low' | 'unknown'
  confidenceScore: number | null
  source: string
  sourceModel: string | null
  status: 'pending' | 'accepted' | 'rejected' | 'superseded' | 'stale'
  createdAt: string
}

export interface TransactionUpdate {
  date?: string
  accountId?: number
  amount?: number
  description?: string
  categoryId?: number
}

export interface TransactionCreate {
  date: string
  accountId: number
  amount: number
  description: string
  categoryId: number
}

export interface TransactionSplitInput {
  id?: number
  amount: number
  description: string
  categoryId: number
}

export interface TransactionSplitSummary {
  transactionId: number
  total: number
  parts: Transaction[]
}

export interface ImportTransaction {
  date: string
  amount: number
  description: string
  categoryId?: number
  allowDuplicate?: boolean
}

export interface ImportRequest {
  accountId: number
  transactions: ImportTransaction[]
  filename?: string
  sourceRowCount?: number
  requestId?: string
}

export interface ImportPreview {
  requestId: string
  duplicates: boolean[]
}

export interface ImportResult {
  imported: number
  total: number
  batchId: number
  duplicates: number
  failed: number
}

export interface ImportBatch {
  id: number
  filename: string
  accountId: number
  accountName: string
  createdAt: string
  sourceRows: number
  acceptedRows: number
  duplicateRows: number
  failedRows: number
  status: 'completed' | 'failed' | 'undone'
  undoneAt: string | null
}

export interface MonthlyCategory {
  name: string
  amount: number
  percentage: number
}

export interface AdminQueryRequest {
  sql: string
  allowWrite: boolean
}

export interface AdminQueryResult {
  command: string
  fields: string[]
  rows: Array<Record<string, unknown>>
  rowCount: number
  returnedRows: number
  truncated: boolean
  durationMs: number
  mode: 'read-only' | 'write-enabled'
}
