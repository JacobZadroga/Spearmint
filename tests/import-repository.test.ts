import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { ImportRequest } from '../shared/types'
import { SpearmintDatabase, setDatabaseForTests } from '../server/utils/db'
import { migrateDatabase } from '../server/utils/database-migrations'
import { createTransaction, findTransactions, saveTransactionSplits, updateTransaction } from '../server/utils/repository'
import { importTransactions, listImportBatches, previewImport, undoImport } from '../server/utils/import-repository'

describe('duplicate-safe imports', () => {
  let database: SpearmintDatabase
  const coffee = { date: '2026-02-28', description: 'Coffee   Shop', amount: -5.25 }
  const statement: ImportRequest = {
    accountId: 1, filename: 'statement.csv', transactions: [coffee, { ...coffee, description: ' coffee shop ' }]
  }

  beforeEach(async () => {
    database = new SpearmintDatabase(':memory:')
    setDatabaseForTests(database)
    await migrateDatabase(database)
    database.exec("INSERT INTO account (name, type) VALUES ('Checking', 'Checking'), ('Second', 'Checking')")
  })

  afterEach(() => {
    setDatabaseForTests()
    database.close()
  })

  it('identifies duplicates within a file and on re-import, with a batch audit', async () => {
    expect((await previewImport(statement)).duplicates).toEqual([false, true])
    await expect(importTransactions({ ...statement, sourceRowCount: 3 })).resolves.toMatchObject({
      imported: 1, total: 2, duplicates: 1, failed: 1
    })
    expect((await previewImport(statement)).duplicates).toEqual([true, true])
    await expect(importTransactions(statement)).resolves.toMatchObject({ imported: 0, duplicates: 2 })
    expect(await listImportBatches()).toMatchObject([
      { filename: 'statement.csv', accountName: 'Checking', status: 'completed', sourceRows: 2, acceptedRows: 0, duplicateRows: 2, failedRows: 0 },
      { filename: 'statement.csv', accountName: 'Checking', status: 'completed', sourceRows: 3, acceptedRows: 1, duplicateRows: 1, failedRows: 1 }
    ])
    expect(await findTransactions()).toHaveLength(1)
  })

  it('detects existing ledger entries, preserves reviewed overrides and retries the same submission safely', async () => {
    await createTransaction({ ...coffee, accountId: 1, categoryId: 1 })
    const otherAccount = await previewImport({ ...statement, accountId: 2 })
    expect(otherAccount.duplicates).toEqual([false, true])
    const review = await previewImport(statement)
    expect(review.duplicates).toEqual([true, true])
    const request = {
      ...statement,
      requestId: review.requestId,
      transactions: [{ ...coffee, allowDuplicate: true, categoryId: 99999 }, statement.transactions[1]!]
    }
    const result = await importTransactions(request)
    expect(result).toMatchObject({ imported: 1, duplicates: 1 })
    expect(await importTransactions(request)).toEqual(result)
    await expect(importTransactions({ ...request, filename: 'different.csv' })).rejects.toMatchObject({ statusCode: 409 })
    expect(await findTransactions()).toHaveLength(2)
    expect((await findTransactions())[0]?.category).toBe('Uncategorized')
  })

  it('rechecks duplicates when two imports race after preview', async () => {
    const request = { ...statement, transactions: [coffee] }
    expect((await previewImport(request)).duplicates).toEqual([false])
    const results = await Promise.all([importTransactions(request), importTransactions(request)])
    expect(results.map(result => result.imported).sort()).toEqual([0, 1])
    expect(await findTransactions()).toHaveLength(1)
  })

  it('remembers the original imported fingerprint after an edit and undoes only the chosen batch', async () => {
    const first = await importTransactions({ ...statement, transactions: [coffee] })
    const original = (await findTransactions())[0]!
    await updateTransaction(original.id, { date: '2026-03-01', description: 'Edited', amount: -6 })
    await saveTransactionSplits(original.id, [
      { id: original.id, categoryId: 1, description: 'Edited', amount: -4 },
      { categoryId: 1, description: 'Split', amount: -2 }
    ])
    expect((await previewImport(statement)).duplicates).toEqual([true, true])

    const other = await importTransactions({ ...statement, transactions: [{ ...coffee, allowDuplicate: true }] })
    await createTransaction({ ...coffee, accountId: 2, categoryId: 1 })
    const undone = await undoImport(first.batchId)
    expect(undone).toMatchObject({ status: 'undone', acceptedRows: 1, undoneAt: expect.any(String) })
    expect(await undoImport(first.batchId)).toEqual(undone)
    expect(await listImportBatches()).toMatchObject([{ id: other.batchId, status: 'completed' }, { id: first.batchId, status: 'undone' }])
    expect(await findTransactions()).toMatchObject([{ accountId: 2 }, { accountId: 1, description: coffee.description }])
    expect(await findTransactions()).toHaveLength(2)

    await undoImport(other.batchId)
    expect((await previewImport(statement)).duplicates).toEqual([false, true])
  })

  it('rolls back every row on a write failure, records the failure and can retry', async () => {
    database.exec(`
      CREATE TRIGGER fail_import BEFORE INSERT ON transactiondetails
      WHEN NEW.description = 'Fail me' BEGIN SELECT RAISE(ABORT, 'synthetic import failure'); END
    `)
    const input = { ...statement, transactions: [coffee, { ...coffee, description: 'Fail me' }] }
    const preview = await previewImport(input)
    const request = { ...input, requestId: preview.requestId }
    await expect(importTransactions(request)).rejects.toThrow('synthetic import failure')
    expect(await findTransactions()).toEqual([])
    expect(await listImportBatches()).toMatchObject([{ status: 'failed', acceptedRows: 0, failedRows: 2 }])
    expect((await database.query('SELECT id FROM transactions')).rows).toEqual([])

    database.exec('DROP TRIGGER fail_import')
    await expect(importTransactions(request)).resolves.toMatchObject({ imported: 2 })
    expect(await listImportBatches()).toMatchObject([{ status: 'completed' }, { status: 'failed' }])
  })
})
