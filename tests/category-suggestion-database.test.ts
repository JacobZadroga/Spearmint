import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { SpearmintDatabase, setDatabaseForTests } from '../server/utils/db'
import { migrateDatabase } from '../server/utils/database-migrations'
import {
  findPendingCategorizations, findTransaction, saveTransactionSplits,
  submitCategorySuggestion, updateTransaction
} from '../server/utils/repository'
import { importTransactions } from '../server/utils/import-repository'
import { financeReaders } from '../server/utils/agent-repository'

describe('SQLite category suggestion integration', () => {
  const database = new SpearmintDatabase(':memory:')
  let uncategorized: number
  let dining: number

  beforeAll(async () => {
    setDatabaseForTests(database)
    await migrateDatabase(database)
    const categories = await database.query<{ id: number, name: string }>('SELECT id, name FROM category')
    uncategorized = categories.rows.find(row => row.name === 'Uncategorized')!.id
    dining = categories.rows.find(row => row.name === 'Dining')!.id
  })

  beforeEach(async () => {
    database.exec('DELETE FROM category_suggestion; DELETE FROM transactiondetails; DELETE FROM transactions; DELETE FROM account;')
    await database.query("INSERT INTO account (name, type) VALUES ('Checking', 'Checking')")
    await importTransactions({ accountId: 1, transactions: [{ date: '2026-09-17', amount: -10, description: 'Coffee' }] })
  })

  afterAll(() => {
    setDatabaseForTests()
    database.close()
  })

  async function suggest(categoryId: number | null = dining, key = 'suggestion-0001') {
    const pending = (await findPendingCategorizations())[0]!
    return submitCategorySuggestion({
      transactionId: pending.transaction.id,
      revision: pending.revision,
      categoryId,
      reason: categoryId === null ? 'No available category is a reliable fit.' : 'Past coffee purchases used Dining.',
      confidence: categoryId === null ? 'low' : 'high',
      confidenceScore: categoryId === null ? 20 : 92,
      sourceModel: 'test-model',
      idempotencyKey: key
    })
  }

  it('stores all suggestion metadata without changing the official category', async () => {
    const saved = await suggest()
    expect(saved).toMatchObject({
      categoryId: dining, categoryName: 'Dining', confidence: 'high', confidenceScore: 92,
      source: 'mcp', sourceModel: 'test-model', status: 'pending'
    })
    expect(await findTransaction(1)).toMatchObject({ categoryId: uncategorized, categorySuggestion: saved })
    expect(await findPendingCategorizations()).toEqual([])
  })

  it('records acceptance and a corrected category as lifecycle history', async () => {
    await suggest()
    await updateTransaction(1, { categoryId: dining })
    expect((await findTransaction(1))?.categorySuggestion).toBeNull()
    expect((await database.query<{ status: string, accepted_category_id: number }>(
      'SELECT status, accepted_category_id FROM category_suggestion WHERE transaction_detail_id = 1'
    )).rows[0]).toEqual({ status: 'accepted', accepted_category_id: dining })

    await database.query('UPDATE transactiondetails SET category_id = $1 WHERE id = 1', [uncategorized])
    await suggest(dining, 'suggestion-0002')
    const groceries = (await database.query<{ id: number }>("SELECT id FROM category WHERE name = 'Groceries'")).rows[0]!.id
    await updateTransaction(1, { categoryId: groceries })
    expect((await database.query<{ status: string, accepted_category_id: number, feedback: string }>(
      "SELECT status, accepted_category_id, feedback FROM category_suggestion WHERE idempotency_key = 'suggestion-0002'"
    )).rows[0]).toEqual({ status: 'rejected', accepted_category_id: groceries, feedback: 'User selected a different category.' })
  })

  it('rejects stale revisions and invalid category choices', async () => {
    const pending = (await findPendingCategorizations())[0]!
    await updateTransaction(1, { description: 'Rent' })
    await expect(submitCategorySuggestion({
      transactionId: 1, revision: pending.revision, categoryId: dining, reason: 'Old data',
      confidence: 'low', idempotencyKey: 'suggestion-stale'
    })).rejects.toThrow('changed')

    const fresh = (await findPendingCategorizations())[0]!
    await expect(submitCategorySuggestion({
      transactionId: 1, revision: fresh.revision, categoryId: uncategorized, reason: 'Invalid',
      confidence: 'low', idempotencyKey: 'suggestion-invalid'
    })).rejects.toThrow('other than Uncategorized')
  })

  it('supports no-match results and idempotent retries', async () => {
    const first = await suggest(null, 'suggestion-no-match')
    const retry = await submitCategorySuggestion({
      transactionId: 1,
      revision: 'ignored-on-idempotent-retry',
      categoryId: null,
      reason: 'A retried body is ignored after the key is committed.',
      confidence: 'unknown',
      idempotencyKey: 'suggestion-no-match'
    })
    expect(retry).toEqual(first)
    expect(await financeReaders.categorizationStatus()).toEqual({
      categorized: 0, uncategorized: 1, suggested: 0, noSuggestion: 1, awaitingAi: 0
    })
  })

  it('marks suggestions stale when a transaction is edited or split', async () => {
    await suggest()
    await updateTransaction(1, { description: 'Coffee and snack' })
    expect((await database.query<{ status: string }>('SELECT status FROM category_suggestion')).rows[0]?.status).toBe('stale')
    await suggest(dining, 'suggestion-split')
    const split = await saveTransactionSplits(1, [
      { id: 1, amount: -4, description: 'Coffee', categoryId: dining },
      { amount: -6, description: 'Snack', categoryId: dining }
    ])
    expect(split.parts.every(part => part.categorySuggestion === null)).toBe(true)
  })

  it('computes exact totals across more than 1000 records and honors exclusions', async () => {
    database.exec(`
      WITH RECURSIVE counter(x) AS (VALUES(1) UNION ALL SELECT x + 1 FROM counter WHERE x < 1001)
      INSERT INTO transactions (date, account_id) SELECT '2026-09-17', 1 FROM counter;
      INSERT INTO transactiondetails (transaction_id, amount, category_id, description)
      SELECT id, -10, (SELECT id FROM category WHERE name = 'Dining'), 'Snack' FROM transactions WHERE id > 1;
      INSERT INTO transactions (date, account_id) VALUES ('2026-09-17', 1), ('2026-09-17', 1);
      INSERT INTO transactiondetails (transaction_id, amount, category_id, description)
      VALUES (1003, 50000, (SELECT id FROM category WHERE name = 'Income'), 'Pay'),
             (1004, -20000, (SELECT id FROM category WHERE name = 'Transfer'), 'Transfer');
    `)
    expect(await financeReaders.cashFlow({}, false)).toEqual({ income: 500, expenses: 110.10, net: 389.90, transactionCount: 1003, allocationCount: 1003 })
    expect(await financeReaders.cashFlow({}, true)).toMatchObject({ expenses: 310.10, net: 189.90 })
    expect(await financeReaders.categorySpending({}, false)).toContainEqual({ categoryId: dining, category: 'Dining', income: 0, expenses: 100.10, net: -100.10, transactionCount: 1001, allocationCount: 1001 })
  })
})
