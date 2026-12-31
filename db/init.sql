PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS account (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS category (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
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

CREATE INDEX IF NOT EXISTS idx_transactions_date ON transactions(date);
CREATE INDEX IF NOT EXISTS idx_transactions_account ON transactions(account_id);
CREATE INDEX IF NOT EXISTS idx_transactiondetails_transaction ON transactiondetails(transaction_id);
CREATE INDEX IF NOT EXISTS idx_transactiondetails_category ON transactiondetails(category_id);
CREATE INDEX IF NOT EXISTS idx_transactiondetails_ai_pending ON transactiondetails(id) WHERE "aiCateogryId" IS NULL;
CREATE INDEX IF NOT EXISTS idx_category_suggestion_transaction ON category_suggestion(transaction_detail_id, created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_category_suggestion_pending ON category_suggestion(transaction_detail_id) WHERE status = 'pending';

INSERT INTO category (name)
VALUES
  ('Uncategorized'), ('Income'), ('Housing'), ('Groceries'), ('Dining'), ('Transportation'),
  ('Utilities'), ('Healthcare'), ('Shopping'), ('Entertainment'), ('Travel'), ('Transfer')
ON CONFLICT (name) DO NOTHING;

UPDATE category SET exclude_from_cash_flow = 1 WHERE lower(name) = 'transfer';
