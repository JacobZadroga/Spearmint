import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

const [, , sourceArgument, destinationArgument = './data/spearmint.sqlite'] = process.argv
if (!sourceArgument) {
  console.error('Usage: node scripts/import-postgres-json.mjs <export.json> [destination.sqlite]')
  process.exit(1)
}

const source = resolve(sourceArgument)
const destination = resolve(destinationArgument)
if (existsSync(destination)) {
  console.error(`Refusing to overwrite existing database: ${destination}`)
  process.exit(1)
}

function cents(value) {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(String(value))
  if (!match) throw new Error(`Invalid PostgreSQL money value: ${value}`)
  const absolute = Number(match[2]) * 100 + Number((match[3] ?? '').padEnd(2, '0'))
  if (!Number.isSafeInteger(absolute)) throw new Error(`Money value is outside JavaScript's safe integer range: ${value}`)
  return match[1] ? -absolute : absolute
}

const data = JSON.parse(readFileSync(source, 'utf8'))
for (const key of ['accounts', 'categories', 'transactions', 'details']) {
  if (!Array.isArray(data[key])) throw new Error(`Export is missing the ${key} array.`)
}

mkdirSync(dirname(destination), { recursive: true })
const database = new DatabaseSync(destination, { enableForeignKeyConstraints: true, timeout: 5_000 })
try {
  database.exec(readFileSync(new URL('../db/init.sql', import.meta.url), 'utf8'))
  const insertAccount = database.prepare('INSERT INTO account (id, name, type) VALUES (?, ?, ?)')
  const insertCategory = database.prepare('INSERT INTO category (id, name, exclude_from_cash_flow) VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, exclude_from_cash_flow=excluded.exclude_from_cash_flow')
  const insertTransaction = database.prepare('INSERT INTO transactions (id, date, account_id) VALUES (?, ?, ?)')
  const insertDetail = database.prepare('INSERT INTO transactiondetails (id, transaction_id, amount, category_id, "aiCateogryId", description) VALUES (?, ?, ?, ?, ?, ?)')

  database.exec('BEGIN IMMEDIATE')
  try {
    database.exec('DELETE FROM category')
    for (const row of data.accounts) insertAccount.run(row.id, row.name, row.type)
    for (const row of data.categories) insertCategory.run(row.id, row.name, row.excludeFromCashFlow ? 1 : 0)
    for (const row of data.transactions) insertTransaction.run(row.id, row.date, row.accountId)
    for (const row of data.details) insertDetail.run(row.id, row.transactionId, cents(row.amount), row.categoryId, row.aiCategoryId ?? null, row.description ?? null)
    database.exec('COMMIT')
  } catch (error) {
    database.exec('ROLLBACK')
    throw error
  }

  const foreignKeyFailures = database.prepare('PRAGMA foreign_key_check').all()
  if (foreignKeyFailures.length) throw new Error(`Foreign-key verification failed: ${JSON.stringify(foreignKeyFailures)}`)
  const verifyRows = (name, expected, actual, normalizeExpected = value => value, normalizeActual = value => value) => {
    if (expected.length !== actual.length) throw new Error(`${name} count differs: expected ${expected.length}, found ${actual.length}`)
    for (let index = 0; index < expected.length; index++) {
      const sourceRow = normalizeExpected(expected[index])
      const sqliteRow = normalizeActual(actual[index])
      if (JSON.stringify(sourceRow) !== JSON.stringify(sqliteRow)) {
        throw new Error(`${name} row ${index + 1} differs: expected ${JSON.stringify(sourceRow)}, found ${JSON.stringify(sqliteRow)}`)
      }
    }
  }
  verifyRows('account', data.accounts, database.prepare('SELECT id, name, type FROM account ORDER BY id').all())
  verifyRows(
    'category',
    data.categories,
    database.prepare('SELECT id, name, exclude_from_cash_flow AS excludeFromCashFlow FROM category ORDER BY id').all(),
    row => ({ ...row, excludeFromCashFlow: Boolean(row.excludeFromCashFlow) }),
    row => ({ ...row, excludeFromCashFlow: Boolean(row.excludeFromCashFlow) })
  )
  verifyRows('transactions', data.transactions, database.prepare('SELECT id, date, account_id AS accountId FROM transactions ORDER BY id').all())
  verifyRows(
    'transactiondetails',
    data.details,
    database.prepare('SELECT id, transaction_id AS transactionId, amount, category_id AS categoryId, "aiCateogryId" AS aiCategoryId, description FROM transactiondetails ORDER BY id').all(),
    row => ({ ...row, amount: cents(row.amount), aiCategoryId: row.aiCategoryId ?? null, description: row.description ?? null })
  )
  const count = table => Number(database.prepare(`SELECT count(*) AS count FROM ${table}`).get().count)
  const result = {
    destination,
    rows: {
      account: count('account'),
      category: count('category'),
      transactions: count('transactions'),
      transactiondetails: count('transactiondetails')
    },
    balanceCents: Number(database.prepare('SELECT COALESCE(sum(amount), 0) AS total FROM transactiondetails').get().total),
    integrity: database.prepare('PRAGMA integrity_check').get().integrity_check,
    contentVerified: true
  }
  console.log(JSON.stringify(result, null, 2))
} catch (error) {
  database.close()
  throw error
}
database.close()
