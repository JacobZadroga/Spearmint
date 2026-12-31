import { createHash, randomUUID } from 'node:crypto'
import type { ImportBatch, ImportPreview, ImportRequest, ImportResult, ImportTransaction } from '#shared/types'
import { amountToCents } from '#shared/splits'
import { useDatabase, withTransaction, type DatabaseClient } from './db'
import { insertTransaction } from './repository'

const batchColumns = `
  id, filename, account_id AS accountId, account_name AS accountName, created_at AS createdAt,
  source_rows AS sourceRows, accepted_rows AS acceptedRows, duplicate_rows AS duplicateRows,
  failed_rows AS failedRows, status, undone_at AS undoneAt
`

function importError(statusCode: number, message: string) {
  return Object.assign(new Error(message), { statusCode })
}

function digest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex')
}

function fingerprint(accountId: number, date: string, description: string, cents: number): string {
  const normalized = description.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase()
  return digest([accountId, date, normalized, cents])
}

async function accountName(client: DatabaseClient, id: number): Promise<string> {
  const account = await client.query<{ name: string }>('SELECT name FROM account WHERE id = $1', [id])
  if (!account.rows[0]) throw importError(404, 'The selected account does not exist.')
  return account.rows[0].name
}

async function checkDuplicates(client: DatabaseClient, accountId: number, transactions: ImportTransaction[]) {
  const fingerprints = transactions.map(row => fingerprint(accountId, row.date, row.description, amountToCents(row.amount)))
  const saved = await client.query<{ fingerprint: string }>(`
    SELECT DISTINCT fingerprint FROM import_batch_transactions
    WHERE fingerprint IN (SELECT value FROM json_each($1))
  `, [JSON.stringify(fingerprints)])
  const seen = new Set(saved.rows.map(row => row.fingerprint))

  // Include existing ledger entries, including imports created before batch tracking.
  const ledger = await client.query<{ date: string, cents: number, descriptions: string }>(`
    SELECT t.date, SUM(td.amount) AS cents, json_group_array(COALESCE(td.description, '')) AS descriptions
    FROM transactions t JOIN transactiondetails td ON td.transaction_id = t.id
    WHERE t.account_id = $1 AND t.date IN (SELECT value FROM json_each($2))
    GROUP BY t.id
  `, [accountId, JSON.stringify([...new Set(transactions.map(row => row.date))])])
  const candidates = new Set(fingerprints)
  for (const row of ledger.rows) {
    for (const description of JSON.parse(row.descriptions) as string[]) {
      const key = fingerprint(accountId, row.date, description, row.cents)
      if (candidates.has(key)) seen.add(key)
    }
  }

  return fingerprints.map((key) => {
    const duplicate = seen.has(key)
    seen.add(key)
    return { key, duplicate }
  })
}

export async function previewImport(input: ImportRequest): Promise<ImportPreview> {
  return withTransaction(async (client) => {
    await accountName(client, input.accountId)
    const matches = await checkDuplicates(client, input.accountId, input.transactions)
    return { requestId: randomUUID(), duplicates: matches.map(match => match.duplicate) }
  })
}

export async function importTransactions(input: ImportRequest): Promise<ImportResult> {
  const { accountId, transactions, requestId } = input
  const filename = input.filename ?? 'API import'
  const sourceRows = input.sourceRowCount ?? transactions.length
  const signature = requestId ? digest([
    accountId, filename, sourceRows,
    transactions.map(row => [row.date, row.amount, row.description, row.categoryId, row.allowDuplicate === true])
  ]) : null

  const outcome = await withTransaction(async (client) => {
    if (requestId) {
      const existing = await client.query<ImportBatch & { signature: string }>(`
        SELECT ${batchColumns}, request_signature AS signature FROM import_batches WHERE request_id = $1
      `, [requestId])
      const batch = existing.rows[0]
      if (batch) {
        if (batch.signature !== signature || batch.status !== 'completed') {
          throw importError(409, 'This import review has already been used. Review the current file again.')
        }
        return {
          result: { batchId: batch.id, imported: batch.acceptedRows, total: transactions.length, duplicates: batch.duplicateRows, failed: batch.failedRows }
        }
      }
    }

    const name = await accountName(client, accountId)
    const categories = await client.query<{ id: number, name: string }>('SELECT id, name FROM category')
    const categoryIds = new Set(categories.rows.map(category => category.id))
    const uncategorized = categories.rows.find(category => category.name.toLowerCase() === 'uncategorized')
    if (!uncategorized) throw importError(409, 'Create an Uncategorized category before importing.')

    const matches = await checkDuplicates(client, accountId, transactions)
    const accepted = transactions.flatMap((row, index) => {
      const match = matches[index]!
      return match.duplicate && !row.allowDuplicate ? [] : [{ row, key: match.key }]
    })
    const duplicates = transactions.length - accepted.length
    const failed = sourceRows - transactions.length

    const batch = await client.query<{ id: number }>(`
      INSERT INTO import_batches (filename, account_id, account_name, source_rows, accepted_rows,
        duplicate_rows, failed_rows, status, request_id, request_signature)
      VALUES ($1, $2, $3, $4, $5, $6, $7, 'completed', $8, $9) RETURNING id
    `, [filename, accountId, name, sourceRows, accepted.length, duplicates, failed, requestId, signature])
    const batchId = batch.rows[0]!.id

    await client.query('SAVEPOINT import_rows')
    try {
      for (const { row, key } of accepted) {
        const categoryId = row.categoryId && categoryIds.has(row.categoryId) ? row.categoryId : uncategorized.id
        const { transactionId } = await insertTransaction(client, accountId, { ...row, categoryId })
        await client.query(`
          INSERT INTO import_batch_transactions (transaction_id, batch_id, fingerprint) VALUES ($1, $2, $3)
        `, [transactionId, batchId, key])
      }
    } catch (error) {
      await client.query('ROLLBACK TO import_rows')
      await client.query('RELEASE import_rows')
      await client.query(`
        UPDATE import_batches SET status = 'failed', accepted_rows = 0, failed_rows = $2,
          request_id = NULL, request_signature = NULL WHERE id = $1
      `, [batchId, failed + accepted.length])
      return { error }
    }
    await client.query('RELEASE import_rows')

    return { result: { batchId, imported: accepted.length, total: transactions.length, duplicates, failed } }
  })

  if ('error' in outcome) throw outcome.error
  return outcome.result
}

export async function listImportBatches(): Promise<ImportBatch[]> {
  const result = await useDatabase().query<ImportBatch>(`
    SELECT ${batchColumns} FROM import_batches ORDER BY id DESC
  `)
  return result.rows
}

export async function undoImport(batchId: number): Promise<ImportBatch> {
  return withTransaction(async (client) => {
    const result = await client.query<ImportBatch>(`
      SELECT ${batchColumns} FROM import_batches WHERE id = $1
    `, [batchId])
    const batch = result.rows[0]
    if (!batch) throw importError(404, 'Import batch not found.')
    if (batch.status === 'undone') return batch
    if (batch.status !== 'completed') throw importError(409, 'Only completed imports can be undone.')

    await client.query(`
      DELETE FROM transactions WHERE id IN (
        SELECT transaction_id FROM import_batch_transactions WHERE batch_id = $1
      )
    `, [batchId])
    const updated = await client.query<ImportBatch>(`
      UPDATE import_batches SET status = 'undone', undone_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
      WHERE id = $1 RETURNING ${batchColumns}
    `, [batchId])
    return updated.rows[0]!
  })
}
