import type { SpearmintDatabase } from './db'

const schema = `
  CREATE TABLE IF NOT EXISTS wealth_positions (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL,
    type TEXT NOT NULL CHECK (type IN ('Real estate','Vehicle','Investment','Cash','Other asset','Mortgage','Auto loan','Student loan','Credit card','Personal loan','Other liability')),
    notes TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE IF NOT EXISTS wealth_valuations (
    position_id INTEGER NOT NULL REFERENCES wealth_positions(id) ON DELETE CASCADE,
    date TEXT NOT NULL CHECK (date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    value_cents INTEGER NOT NULL CHECK (typeof(value_cents) = 'integer' AND value_cents BETWEEN 0 AND 999999999999),
    PRIMARY KEY (position_id, date)
  );
  CREATE TABLE IF NOT EXISTS account (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL, type TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS category (
    id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE,
    exclude_from_cash_flow INTEGER NOT NULL DEFAULT 0 CHECK (exclude_from_cash_flow IN (0, 1))
  );
  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY,
    date TEXT NOT NULL CHECK (date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'),
    account_id INTEGER NOT NULL REFERENCES account(id) ON DELETE CASCADE,
    version INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS transactiondetails (
    id INTEGER PRIMARY KEY,
    transaction_id INTEGER NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
    amount INTEGER NOT NULL,
    category_id INTEGER NOT NULL REFERENCES category(id) ON DELETE RESTRICT,
    "aiCateogryId" INTEGER REFERENCES category(id) ON DELETE SET NULL,
    description TEXT,
    version INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS category_suggestion (
    id INTEGER PRIMARY KEY,
    transaction_detail_id INTEGER NOT NULL REFERENCES transactiondetails(id) ON DELETE CASCADE,
    suggested_category_id INTEGER REFERENCES category(id) ON DELETE SET NULL,
    reason TEXT NOT NULL CHECK (length(reason) BETWEEN 1 AND 1000),
    confidence TEXT NOT NULL DEFAULT 'unknown' CHECK (confidence IN ('high', 'medium', 'low', 'unknown')),
    confidence_score INTEGER CHECK (confidence_score BETWEEN 0 AND 100),
    source TEXT NOT NULL,
    source_model TEXT,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'rejected', 'superseded', 'stale')),
    transaction_version INTEGER NOT NULL,
    parent_version INTEGER NOT NULL,
    idempotency_key TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    resolved_at TEXT,
    resolved_by TEXT,
    accepted_category_id INTEGER REFERENCES category(id) ON DELETE SET NULL,
    feedback TEXT,
    UNIQUE (source, idempotency_key)
  );
  CREATE TABLE IF NOT EXISTS tags (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK (length(trim(name)) BETWEEN 1 AND 100)
  );
  CREATE TABLE IF NOT EXISTS transaction_tags (
    detail_id INTEGER NOT NULL REFERENCES transactiondetails(id) ON DELETE CASCADE,
    tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (detail_id, tag_id)
  );
  CREATE INDEX IF NOT EXISTS idx_transaction_tags_tag ON transaction_tags(tag_id, detail_id);
  CREATE TABLE IF NOT EXISTS import_batches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    filename TEXT NOT NULL,
    account_id INTEGER NOT NULL,
    account_name TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    source_rows INTEGER NOT NULL,
    accepted_rows INTEGER NOT NULL,
    duplicate_rows INTEGER NOT NULL,
    failed_rows INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('completed', 'failed', 'undone')),
    undone_at TEXT,
    request_id TEXT UNIQUE,
    request_signature TEXT
  );

  CREATE TABLE IF NOT EXISTS import_batch_transactions (
    transaction_id INTEGER PRIMARY KEY REFERENCES transactions(id) ON DELETE CASCADE,
    batch_id INTEGER NOT NULL REFERENCES import_batches(id) ON DELETE RESTRICT,
    fingerprint TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_import_batch_transactions_batch ON import_batch_transactions(batch_id);
  CREATE INDEX IF NOT EXISTS idx_import_batch_transactions_fingerprint ON import_batch_transactions(fingerprint);
  CREATE INDEX IF NOT EXISTS idx_transactions_account_date ON transactions(account_id, date);
`

export async function migrateDatabase(database: SpearmintDatabase): Promise<void> {
  database.exec(schema)
  const columns = async (table: string) => new Set((await database.query<{ name: string }>(`PRAGMA table_info(${table})`)).rows.map(row => row.name))
  const categoryColumns = await columns('category')
  const transactionColumns = await columns('transactions')
  const detailColumns = await columns('transactiondetails')
  if (!categoryColumns.has('exclude_from_cash_flow')) database.exec('ALTER TABLE category ADD COLUMN exclude_from_cash_flow INTEGER NOT NULL DEFAULT 0 CHECK (exclude_from_cash_flow IN (0, 1))')
  if (!transactionColumns.has('version')) database.exec('ALTER TABLE transactions ADD COLUMN version INTEGER NOT NULL DEFAULT 1')
  if (!detailColumns.has('aiCateogryId')) database.exec('ALTER TABLE transactiondetails ADD COLUMN "aiCateogryId" INTEGER REFERENCES category(id) ON DELETE SET NULL')
  if (!detailColumns.has('version')) database.exec('ALTER TABLE transactiondetails ADD COLUMN version INTEGER NOT NULL DEFAULT 1')
  database.exec(`
    CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions(date);
    CREATE INDEX IF NOT EXISTS idx_transactions_account ON transactions(account_id);
    CREATE INDEX IF NOT EXISTS idx_transactiondetails_transaction ON transactiondetails(transaction_id);
    CREATE INDEX IF NOT EXISTS idx_transactiondetails_category ON transactiondetails(category_id);
    CREATE INDEX IF NOT EXISTS idx_transactiondetails_ai_pending ON transactiondetails(id) WHERE "aiCateogryId" IS NULL;
    CREATE INDEX IF NOT EXISTS idx_category_suggestion_transaction ON category_suggestion(transaction_detail_id, created_at DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_category_suggestion_pending ON category_suggestion(transaction_detail_id) WHERE status = 'pending';
    INSERT OR IGNORE INTO category_suggestion (
      transaction_detail_id, suggested_category_id, reason, confidence, source, status,
      transaction_version, parent_version, idempotency_key
    )
    SELECT td.id, td."aiCateogryId", 'Migrated legacy AI suggestion.', 'unknown', 'legacy', 'pending',
           td.version, t.version, 'legacy-' || td.id
    FROM transactiondetails td
    JOIN transactions t ON t.id = td.transaction_id
    WHERE td."aiCateogryId" IS NOT NULL;
    PRAGMA user_version = 3;
  `)
  const categoryCount = await database.query<{ count: number }>('SELECT count(*) AS count FROM category')
  if (Number(categoryCount.rows[0]?.count) === 0) {
    database.exec(`
      INSERT INTO category (name) VALUES
        ('Uncategorized'), ('Income'), ('Housing'), ('Groceries'), ('Dining'), ('Transportation'),
        ('Utilities'), ('Healthcare'), ('Shopping'), ('Entertainment'), ('Travel'), ('Transfer');
      UPDATE category SET exclude_from_cash_flow = 1 WHERE lower(name) = 'transfer';
    `)
  }
}
