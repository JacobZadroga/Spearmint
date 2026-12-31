import type {
  Account,
  AccountBalance,
  Category,
  CategorySuggestion,
  ImportTransaction,
  Transaction,
  TransactionCreate,
  TransactionFilters,
  TransactionSplitInput,
  TransactionSplitSummary,
  TransactionUpdate
} from '#shared/types'
import { amountToCents, splitAmountsError } from '#shared/splits'
import { useDatabase, withTransaction, type DatabaseClient } from './db'

function createError(input: { statusCode: number, statusMessage?: string, message: string }) {
  return Object.assign(new Error(input.message), input)
}

export interface PendingCategorization {
  transaction: Transaction
  revision: string
}

export interface CategorySuggestionInput {
  transactionId: number
  revision: string
  categoryId: number | null
  reason: string
  confidence: CategorySuggestion['confidence']
  confidenceScore?: number | null
  sourceModel?: string | null
  idempotencyKey: string
}

interface TransactionRow {
  id: number
  transaction_id: number
  date: string
  account_id: number
  account: string
  amount: number
  description: string | null
  category_id: number
  category: string
  suggestion_id: number | null
  suggested_category_id: number | null
  suggested_category: string | null
  suggestion_reason: string | null
  suggestion_confidence: CategorySuggestion['confidence'] | null
  suggestion_confidence_score: number | null
  suggestion_source: string | null
  suggestion_source_model: string | null
  suggestion_status: CategorySuggestion['status'] | null
  suggestion_created_at: string | null
  exclude_from_cash_flow: number | boolean
  split_count: string | number
  tags_json: string
}

interface AccountRow {
  id: number
  name: string
  type: Account['type']
  balance?: string | number
}

interface CategoryRow {
  id: number
  name: string
  exclude_from_cash_flow: number | boolean
}

interface SuggestionRow {
  id: number
  suggested_category_id: number | null
  suggested_category: string | null
  reason: string
  confidence: CategorySuggestion['confidence']
  confidence_score: number | null
  source: string
  source_model: string | null
  status: CategorySuggestion['status']
  created_at: string
}

function toCategorySuggestion(row: SuggestionRow): CategorySuggestion {
  return {
    id: row.id,
    categoryId: row.suggested_category_id,
    categoryName: row.suggested_category,
    reason: row.reason,
    confidence: row.confidence,
    confidenceScore: row.confidence_score,
    source: row.source,
    sourceModel: row.source_model,
    status: row.status,
    createdAt: row.created_at
  }
}

function revisionToken(id: number, version: string | number, parentVersion: string | number): string {
  return Buffer.from(`${id}:${version}:${parentVersion}`).toString('base64url')
}

function parseRevisionToken(value: string): { id: number, version: number, parentVersion: number } | null {
  try {
    const [id, version, parentVersion, extra] = Buffer.from(value, 'base64url').toString('utf8').split(':')
    const parsed = [id, version, parentVersion].map(Number)
    if (extra !== undefined || parsed.some(item => !Number.isSafeInteger(item) || item <= 0)) return null
    return { id: parsed[0]!, version: parsed[1]!, parentVersion: parsed[2]! }
  } catch {
    return null
  }
}

const transactionSelect = `
  SELECT
    td.version,
    t.version AS parent_version,
    td.id,
    t.id AS transaction_id,
    t.date,
    t.account_id,
    a.name AS account,
    td.amount,
    COALESCE(td.description, '') AS description,
    td.category_id,
    c.name AS category,
    cs.id AS suggestion_id,
    cs.suggested_category_id,
    suggested_c.name AS suggested_category,
    cs.reason AS suggestion_reason,
    cs.confidence AS suggestion_confidence,
    cs.confidence_score AS suggestion_confidence_score,
    cs.source AS suggestion_source,
    cs.source_model AS suggestion_source_model,
    cs.status AS suggestion_status,
    cs.created_at AS suggestion_created_at,
    c.exclude_from_cash_flow,
    (SELECT json_group_array(json_object('id', tag.id, 'name', tag.name)) FROM transaction_tags tt JOIN tags tag ON tag.id = tt.tag_id WHERE tt.detail_id = td.id) AS tags_json,
    (SELECT COUNT(*) FROM transactiondetails split_td WHERE split_td.transaction_id = t.id) AS split_count
  FROM transactiondetails td
  JOIN transactions t ON t.id = td.transaction_id
  JOIN account a ON a.id = t.account_id
  JOIN category c ON c.id = td.category_id
  LEFT JOIN category_suggestion cs ON cs.id = (
    SELECT pending.id FROM category_suggestion pending
    WHERE pending.transaction_detail_id = td.id AND pending.status = 'pending'
    ORDER BY pending.created_at DESC, pending.id DESC LIMIT 1
  )
  LEFT JOIN category suggested_c ON suggested_c.id = cs.suggested_category_id
`

function toTransaction(row: TransactionRow): Transaction {
  const tags = JSON.parse(row.tags_json || '[]') as NonNullable<Transaction['tags']>
  return {
    ...(tags.length ? { tags } : {}),
    id: row.id,
    transactionId: row.transaction_id,
    date: row.date,
    accountId: row.account_id,
    account: row.account,
    amount: Number(row.amount) / 100,
    description: row.description ?? '',
    categoryId: row.category_id,
    category: row.category,
    categorySuggestion: row.suggestion_id === null ? null : {
      id: row.suggestion_id,
      categoryId: row.suggested_category_id,
      categoryName: row.suggested_category,
      reason: row.suggestion_reason!,
      confidence: row.suggestion_confidence!,
      confidenceScore: row.suggestion_confidence_score,
      source: row.suggestion_source!,
      sourceModel: row.suggestion_source_model,
      status: row.suggestion_status!,
      createdAt: row.suggestion_created_at!
    },
    excludeFromCashFlow: Boolean(row.exclude_from_cash_flow),
    splitCount: Number(row.split_count)
  }
}

export async function findTransactions(filters: TransactionFilters = {}, analytics?: {
  accountIds: number[], categoryIds: number[], includeExcluded: boolean, direction?: 'income' | 'expense'
}, options: {
  limit?: number, offset?: number, excludeUncategorized?: boolean, excludeId?: number
} = {}): Promise<Transaction[]> {
  const conditions: string[] = []
  const values: unknown[] = []

  const add = (condition: string, value: unknown) => {
    values.push(value)
    conditions.push(condition.replace('?', `$${values.length}`))
  }
  const addMany = (column: string, items: number[]) => {
    const placeholders = items.map((item) => {
      values.push(item)
      return `$${values.length}`
    })
    conditions.push(`${column} IN (${placeholders.join(', ')})`)
  }

  if (filters.description) add("instr(lower(COALESCE(td.description, '')), lower(?)) > 0", filters.description)
  if (filters.accountId) add('t.account_id = ?', filters.accountId)
  if (filters.categoryId) add('td.category_id = ?', filters.categoryId)
  if (filters.tagId) add('EXISTS (SELECT 1 FROM transaction_tags tt WHERE tt.detail_id = td.id AND tt.tag_id = ?)', filters.tagId)
  if (filters.startDate) add('t.date >= ?', filters.startDate)
  if (filters.endDate) add('t.date <= ?', filters.endDate)
  if (options.excludeUncategorized) conditions.push("lower(c.name) <> 'uncategorized'")
  if (options.excludeId) add('td.id <> ?', options.excludeId)
  if (analytics?.accountIds.length) addMany('t.account_id', analytics.accountIds)
  if (analytics?.categoryIds.length) addMany('td.category_id', analytics.categoryIds)
  if (analytics && !analytics.includeExcluded) conditions.push('NOT c.exclude_from_cash_flow')
  if (analytics?.direction === 'income') conditions.push('td.amount > 0')
  if (analytics?.direction === 'expense') conditions.push('td.amount < 0')

  const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : ''
  // Chart drill-downs must remain complete; normal searches and agent pages are bounded.
  const limit = options.limit ?? (analytics ? undefined : 1000)
  let pagination = ''
  if (limit !== undefined) {
    values.push(limit)
    pagination += ` LIMIT $${values.length}`
  }
  if (options.offset !== undefined) {
    values.push(options.offset)
    pagination += ` OFFSET $${values.length}`
  }
  const result = await useDatabase().query<TransactionRow>(
    `${transactionSelect}${where} ORDER BY t.date DESC, td.id DESC${pagination}`,
    values
  )
  return result.rows.map(toTransaction)
}

export async function findTransaction(id: number): Promise<Transaction | null> {
  const result = await useDatabase().query<TransactionRow>(
    `${transactionSelect} WHERE td.id = $1`,
    [id]
  )
  return result.rows[0] ? toTransaction(result.rows[0]) : null
}

export async function findPendingCategorizations(afterId = 0, limit = 20): Promise<PendingCategorization[]> {
  const result = await useDatabase().query<TransactionRow & { version: string | number, parent_version: string | number }>(`
    ${transactionSelect}
    WHERE td.id > $1 AND lower(c.name) = 'uncategorized'
      AND NOT EXISTS (
        SELECT 1 FROM category_suggestion pending
        WHERE pending.transaction_detail_id = td.id AND pending.status = 'pending'
      )
    ORDER BY td.id LIMIT $2
  `, [afterId, limit])
  return result.rows.map(row => ({
    transaction: toTransaction(row),
    revision: revisionToken(row.id, row.version, row.parent_version)
  }))
}

export async function submitCategorySuggestion(input: CategorySuggestionInput): Promise<CategorySuggestion> {
  return withTransaction(async (client) => {
    const existing = await client.query<SuggestionRow>(`
      SELECT cs.id, cs.suggested_category_id, c.name AS suggested_category, cs.reason, cs.confidence,
             cs.confidence_score, cs.source, cs.source_model, cs.status, cs.created_at
      FROM category_suggestion cs
      LEFT JOIN category c ON c.id = cs.suggested_category_id
      WHERE cs.source = 'mcp' AND cs.idempotency_key = $1
    `, [input.idempotencyKey])
    if (existing.rows[0]) return toCategorySuggestion(existing.rows[0])

    const revision = parseRevisionToken(input.revision)
    if (!revision || revision.id !== input.transactionId) {
      throw createError({ statusCode: 409, message: 'The transaction revision is invalid. Reload the pending queue.' })
    }

    const current = await client.query<{
      version: string | number, parent_version: string | number, category: string
    }>(`
      SELECT td.version, t.version AS parent_version, c.name AS category
      FROM transactiondetails td
      JOIN transactions t ON t.id = td.transaction_id
      JOIN category c ON c.id = td.category_id
      WHERE td.id = $1
    `, [input.transactionId])
    const row = current.rows[0]
    if (!row || Number(row.version) !== revision.version || Number(row.parent_version) !== revision.parentVersion || row.category.toLowerCase() !== 'uncategorized') {
      throw createError({ statusCode: 409, message: 'The transaction changed before the suggestion was saved. Reload the pending queue.' })
    }

    if (input.categoryId !== null) {
      const category = await client.query<{ name: string }>('SELECT name FROM category WHERE id = $1', [input.categoryId])
      if (!category.rows[0] || category.rows[0].name.toLowerCase() === 'uncategorized') {
        throw createError({ statusCode: 400, message: 'The suggested category must be an existing category other than Uncategorized.' })
      }
    }

    const pending = await client.query<{ id: number }>(
      "SELECT id FROM category_suggestion WHERE transaction_detail_id = $1 AND status = 'pending'",
      [input.transactionId]
    )
    if (pending.rows[0]) {
      throw createError({ statusCode: 409, message: 'This transaction already has a pending suggestion.' })
    }

    const inserted = await client.query<SuggestionRow>(`
      INSERT INTO category_suggestion (
        transaction_detail_id, suggested_category_id, reason, confidence, confidence_score,
        source, source_model, transaction_version, parent_version, idempotency_key
      ) VALUES ($1, $2, $3, $4, $5, 'mcp', $6, $7, $8, $9)
      RETURNING id, suggested_category_id, NULL AS suggested_category, reason, confidence,
                confidence_score, source, source_model, status, created_at
    `, [
      input.transactionId, input.categoryId, input.reason, input.confidence,
      input.confidenceScore ?? null, input.sourceModel ?? null, revision.version,
      revision.parentVersion, input.idempotencyKey
    ])
    const suggestion = inserted.rows[0]!
    if (suggestion.suggested_category_id !== null) {
      const category = await client.query<{ name: string }>('SELECT name FROM category WHERE id = $1', [suggestion.suggested_category_id])
      suggestion.suggested_category = category.rows[0]?.name ?? null
    }
    return toCategorySuggestion(suggestion)
  })
}

async function resolvePendingSuggestions(
  client: DatabaseClient,
  detailId: number,
  acceptedCategoryId: number | null
) {
  await client.query(`
    UPDATE category_suggestion
    SET status = CASE
          WHEN $1 IS NULL THEN 'stale'
          WHEN suggested_category_id = $1 THEN 'accepted'
          ELSE 'rejected'
        END,
        resolved_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
        resolved_by = 'user',
        accepted_category_id = $1,
        feedback = CASE
          WHEN $1 IS NOT NULL AND suggested_category_id <> $1 THEN 'User selected a different category.'
          ELSE feedback
        END
    WHERE status = 'pending' AND transaction_detail_id = $2
  `, [acceptedCategoryId, detailId])
}

export async function updateTransaction(id: number, update: TransactionUpdate): Promise<Transaction | null> {
  const current = await useDatabase().query<{
    transaction_id: number
    account_id: number
    description: string
    category_id: number
    amount: string | number
    date: string
    account: string
    category: string
    detail_count: string | number
  }>(
    `
      SELECT
        td.transaction_id,
        t.account_id,
        COALESCE(td.description, '') AS description,
        td.category_id,
        td.amount,
        t.date,
        a.name AS account,
        c.name AS category
        ,(SELECT COUNT(*) FROM transactiondetails split_td WHERE split_td.transaction_id = t.id) AS detail_count
      FROM transactiondetails td
      JOIN transactions t ON t.id = td.transaction_id
      JOIN account a ON a.id = t.account_id
      JOIN category c ON c.id = td.category_id
      WHERE td.id = $1
    `,
    [id]
  )
  const row = current.rows[0]
  if (!row) return null
  if (update.amount !== undefined && Number(row.detail_count) > 1) {
    throw createError({ statusCode: 409, message: 'Edit split amounts together in the transaction allocation editor.' })
  }

  const categoryId = update.categoryId ?? row.category_id
  if (update.categoryId !== undefined) {
    const found = await useDatabase().query<{ name: string }>('SELECT name FROM category WHERE id = $1', [update.categoryId])
    if (!found.rows[0]) throw createError({ statusCode: 400, message: 'The selected category does not exist.' })
  }

  const accountId = update.accountId ?? row.account_id
  if (update.accountId !== undefined) {
    const found = await useDatabase().query<{ name: string }>('SELECT name FROM account WHERE id = $1', [update.accountId])
    if (!found.rows[0]) throw createError({ statusCode: 400, message: 'The selected account does not exist.' })
  }

  const description = update.description ?? row.description
  const date = update.date ?? row.date
  const amount = update.amount === undefined ? Number(row.amount) : amountToCents(update.amount)
  await withTransaction(async (client) => {
    const acceptedCategoryId = update.categoryId !== undefined && row.category.toLowerCase() === 'uncategorized'
      && categoryId !== row.category_id
      ? categoryId
      : null
    await resolvePendingSuggestions(client, id, acceptedCategoryId)
    if (update.date !== undefined || update.accountId !== undefined) {
      await client.query(`
        UPDATE category_suggestion
        SET status = 'stale', resolved_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), resolved_by = 'user'
        WHERE status = 'pending' AND transaction_detail_id IN (
          SELECT id FROM transactiondetails WHERE transaction_id = $1
        )
      `, [row.transaction_id])
      await client.query(
        'UPDATE transactions SET date = $1, account_id = $2, version = version + 1 WHERE id = $3',
        [date, accountId, row.transaction_id]
      )
      await client.query('UPDATE transactiondetails SET "aiCateogryId" = NULL WHERE transaction_id = $1', [row.transaction_id])
    }
    await client.query(
      `
        UPDATE transactiondetails
        SET amount = $1,
            description = $2,
            category_id = $3,
            "aiCateogryId" = NULL,
            version = version + 1
        WHERE id = $4
      `,
      [amount, description, categoryId, id]
    )
  })
  return findTransaction(id)
}

export async function deleteTransaction(id: number): Promise<boolean> {
  return withTransaction(async (client) => {
    const detail = await client.query<{ transaction_id: number }>(
      'SELECT transaction_id FROM transactiondetails WHERE id = $1',
      [id]
    )
    const transactionId = detail.rows[0]?.transaction_id
    if (!transactionId) return false
    const deleted = await client.query('DELETE FROM transactions WHERE id = $1', [transactionId])
    return Boolean(deleted.rowCount)
  })
}

export async function findTransactionSplits(id: number): Promise<TransactionSplitSummary | null> {
  const target = await useDatabase().query<{ transaction_id: number }>(
    'SELECT transaction_id FROM transactiondetails WHERE id = $1',
    [id]
  )
  const transactionId = target.rows[0]?.transaction_id
  if (!transactionId) return null

  const result = await useDatabase().query<TransactionRow>(
    `${transactionSelect} WHERE t.id = $1 ORDER BY td.id`,
    [transactionId]
  )
  const parts = result.rows.map(toTransaction)
  return {
    transactionId,
    total: parts.reduce((sum, part) => sum + amountToCents(part.amount), 0) / 100,
    parts
  }
}

export async function saveTransactionSplits(id: number, parts: TransactionSplitInput[]): Promise<TransactionSplitSummary> {
  const existing = await findTransactionSplits(id)
  if (!existing) throw createError({ statusCode: 404, message: 'Transaction not found.' })

  const amountError = splitAmountsError(existing.total, parts.map(part => part.amount))
  if (amountError) throw createError({ statusCode: 400, statusMessage: 'Invalid allocation', message: amountError })

  const existingIds = new Set(existing.parts.map(part => part.id))
  const suppliedIds = parts.flatMap(part => part.id === undefined ? [] : [part.id])
  if (new Set(suppliedIds).size !== suppliedIds.length) {
    throw createError({ statusCode: 400, message: 'An allocation cannot be included more than once.' })
  }
  if (suppliedIds.some(partId => !existingIds.has(partId))) {
    throw createError({ statusCode: 400, message: 'One of the allocations does not belong to this transaction.' })
  }

  const categoryIds = [...new Set(parts.map(part => part.categoryId))]
  const categoryResult = await useDatabase().query<CategoryRow>(
    `SELECT id, name FROM category WHERE id IN (${categoryIds.map((_, index) => `$${index + 1}`).join(', ')})`,
    categoryIds
  )
  const categoryMap = new Map(categoryResult.rows.map(category => [category.id, category.name]))
  if (categoryMap.size !== categoryIds.length) {
    throw createError({ statusCode: 400, message: 'One of the selected categories does not exist.' })
  }

  const savedIds = await withTransaction(async (client) => {
    const locked = await client.query<{ id: number }>('SELECT id FROM transactions WHERE id = $1', [existing.transactionId])
    if (!locked.rows[0]) throw createError({ statusCode: 409, message: 'The transaction changed before the allocation could be saved.' })

    const current = await client.query<{ id: number, amount: string | number }>(
      'SELECT id, amount FROM transactiondetails WHERE transaction_id = $1 ORDER BY id',
      [existing.transactionId]
    )
    const currentTotal = current.rows.reduce((sum, part) => sum + Number(part.amount), 0)
    if (currentTotal !== amountToCents(existing.total)) {
      throw createError({ statusCode: 409, message: 'The transaction changed before the allocation could be saved. Reload and try again.' })
    }
    await client.query(`
      UPDATE category_suggestion
      SET status = 'stale', resolved_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'), resolved_by = 'user'
      WHERE status = 'pending' AND transaction_detail_id IN (
        SELECT id FROM transactiondetails WHERE transaction_id = $1
      )
    `, [existing.transactionId])

    if (suppliedIds.length) {
      await client.query(
        `DELETE FROM transactiondetails WHERE transaction_id = $1 AND id NOT IN (${suppliedIds.map((_, index) => `$${index + 2}`).join(', ')})`,
        [existing.transactionId, ...suppliedIds]
      )
    } else {
      await client.query('DELETE FROM transactiondetails WHERE transaction_id = $1', [existing.transactionId])
    }

    const ids: number[] = []
    for (const part of parts) {
      if (part.id !== undefined) {
        const updated = await client.query<{ id: number }>(
          `
            UPDATE transactiondetails
            SET amount = $1, category_id = $2, description = $3, "aiCateogryId" = NULL, version = version + 1
            WHERE id = $4 AND transaction_id = $5
            RETURNING id
          `,
          [amountToCents(part.amount), part.categoryId, part.description, part.id, existing.transactionId]
        )
        if (!updated.rows[0]) throw createError({ statusCode: 409, message: 'An allocation changed before it could be saved.' })
        ids.push(updated.rows[0].id)
      } else {
        const inserted = await client.query<{ id: number }>(
          `
            INSERT INTO transactiondetails (transaction_id, amount, category_id, description)
            VALUES ($1, $2, $3, $4)
            RETURNING id
          `,
          [existing.transactionId, amountToCents(part.amount), part.categoryId, part.description]
        )
        ids.push(inserted.rows[0]!.id)
      }
    }
    return ids
  })

  const saved = await findTransactionSplits(savedIds[0]!)
  if (!saved) throw createError({ statusCode: 500, message: 'The allocation was saved but could not be reloaded.' })
  return saved
}

export async function createTransaction(input: TransactionCreate): Promise<Transaction> {
  const database = useDatabase()
  const [account, category] = await Promise.all([
    database.query<{ name: string }>('SELECT name FROM account WHERE id = $1', [input.accountId]),
    database.query<{ name: string }>('SELECT name FROM category WHERE id = $1', [input.categoryId])
  ])

  if (!account.rows[0]) {
    throw createError({ statusCode: 400, message: 'The selected account does not exist.' })
  }
  if (!category.rows[0]) {
    throw createError({ statusCode: 400, message: 'The selected category does not exist.' })
  }

  return withTransaction(async (client) => {
    const { id } = await insertTransaction(client, input.accountId, input)
    const result = await client.query<TransactionRow>(
      `${transactionSelect} WHERE td.id = $1`,
      [id]
    )
    return toTransaction(result.rows[0]!)
  })
}

export async function findAccounts(): Promise<Account[]> {
  const result = await useDatabase().query<AccountRow>('SELECT id, name, type FROM account ORDER BY name')
  return result.rows
}

export async function findBalances(): Promise<AccountBalance[]> {
  const result = await useDatabase().query<AccountRow>(
    `
      SELECT a.id, a.name, a.type, COALESCE(SUM(td.amount), 0) AS balance
      FROM account a
      LEFT JOIN transactions t ON t.account_id = a.id
      LEFT JOIN transactiondetails td ON td.transaction_id = t.id
      GROUP BY a.id, a.name, a.type
      ORDER BY a.name
    `
  )
  return result.rows.map(row => ({ ...row, balance: Number(row.balance) / 100 }))
}

export async function createAccount(input: Omit<Account, 'id'>): Promise<Account> {
  const result = await useDatabase().query<AccountRow>(
    'INSERT INTO account (name, type) VALUES ($1, $2) RETURNING id, name, type',
    [input.name, input.type]
  )
  return result.rows[0]!
}

export async function updateAccount(id: number, input: Omit<Account, 'id'>): Promise<Account | null> {
  const result = await useDatabase().query<AccountRow>(
    'UPDATE account SET name = $1, type = $2 WHERE id = $3 RETURNING id, name, type',
    [input.name, input.type, id]
  )
  return result.rows[0] ?? null
}

export async function deleteAccount(id: number): Promise<boolean> {
  const result = await useDatabase().query('DELETE FROM account WHERE id = $1', [id])
  return Boolean(result.rowCount)
}

export async function findCategories(): Promise<Category[]> {
  const result = await useDatabase().query<CategoryRow>('SELECT id, name, exclude_from_cash_flow FROM category ORDER BY name')
  return result.rows.map(toCategory)
}

export async function createCategory(input: Omit<Category, 'id'>): Promise<Category> {
  try {
    const result = await useDatabase().query<CategoryRow>(
      'INSERT INTO category (name, exclude_from_cash_flow) VALUES ($1, $2) RETURNING id, name, exclude_from_cash_flow',
      [input.name, input.excludeFromCashFlow]
    )
    return toCategory(result.rows[0]!)
  } catch (error: unknown) {
    if (isSqliteConstraint(error, 'UNIQUE')) {
      throw createError({ statusCode: 409, statusMessage: 'Duplicate category', message: 'A category with that name already exists.' })
    }
    throw error
  }
}

export async function updateCategory(id: number, input: Omit<Category, 'id'>): Promise<Category | null> {
  try {
    return await withTransaction(async (client) => {
      const existing = await client.query<{ name: string }>('SELECT name FROM category WHERE id = $1', [id])
      const category = existing.rows[0]
      if (!category) return null
      if (category.name.toLowerCase() === 'uncategorized' && input.name !== category.name) {
        throw createError({ statusCode: 409, message: 'The Uncategorized category is required and cannot be renamed.' })
      }
      const result = await client.query<CategoryRow>(
        'UPDATE category SET name = $1, exclude_from_cash_flow = $2 WHERE id = $3 RETURNING id, name, exclude_from_cash_flow',
        [input.name, input.excludeFromCashFlow, id]
      )
      return toCategory(result.rows[0]!)
    })
  } catch (error: unknown) {
    if (isSqliteConstraint(error, 'UNIQUE')) {
      throw createError({ statusCode: 409, statusMessage: 'Duplicate category', message: 'A category with that name already exists.' })
    }
    throw error
  }
}

export async function deleteCategory(id: number): Promise<boolean> {
  const category = await useDatabase().query<CategoryRow>('SELECT id, name FROM category WHERE id = $1', [id])
  if (category.rows[0]?.name.toLowerCase() === 'uncategorized') {
    throw createError({ statusCode: 409, message: 'The Uncategorized category is required and cannot be deleted.' })
  }
  try {
    const result = await useDatabase().query('DELETE FROM category WHERE id = $1', [id])
    return Boolean(result.rowCount)
  } catch (error: unknown) {
    if (isSqliteConstraint(error, 'FOREIGN KEY')) {
      throw createError({ statusCode: 409, message: 'This category is used by transactions and cannot be deleted.' })
    }
    throw error
  }
}

export async function insertTransaction(
  client: DatabaseClient,
  accountId: number,
  transaction: ImportTransaction & { categoryId: number }
): Promise<{ id: number, transactionId: number }> {
  const parent = await client.query<{ id: number }>(
    'INSERT INTO transactions (date, account_id) VALUES ($1, $2) RETURNING id',
    [transaction.date, accountId]
  )
  const detail = await client.query<{ id: number }>(
    `
      INSERT INTO transactiondetails (transaction_id, amount, category_id, description)
      VALUES ($1, $2, $3, $4)
      RETURNING id
    `,
    [parent.rows[0]!.id, amountToCents(transaction.amount), transaction.categoryId, transaction.description]
  )
  return { id: detail.rows[0]!.id, transactionId: parent.rows[0]!.id }
}

function isSqliteConstraint(error: unknown, messagePart: string): boolean {
  return error instanceof Error && error.message.toUpperCase().includes(messagePart)
}

function toCategory(row: CategoryRow): Category {
  return {
    id: row.id,
    name: row.name,
    excludeFromCashFlow: Boolean(row.exclude_from_cash_flow)
  }
}
