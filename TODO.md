# Spearmint product roadmap


 MANUAL NOTE, add better backup management, it should persist somewhere in the home folder not just the place the repo lives, cause if I overwrite the repo or pull from main I don't want it to get overwritten

Spearmint already covers transaction entry and editing, CSV import/export, split transactions, category review, monthly cash-flow breakdowns, account balances, database backups, and an administrative SQL console.

The next releases should help a user answer three questions with less effort:

1. Where did my money go?
2. What changed, and why?
3. What needs my attention?

Financial totals should always come from deterministic SQLite queries. AI may help select tools, explain results, and propose changes, but it should not invent calculations or silently modify financial data.

## Next releases

Work through these nine priorities in order. Each section below has its own checklist.

1. [Duplicate-safe imports and batch undo](#duplicate-safe-auditable-imports)
2. [CSV validation](#strict-csv-validation)
3. [Account reconciliation and opening balances](#accurate-account-balances-and-reconciliation)
4. [Automatic backups and recovery](#automatic-backups-and-recovery)
5. [Categorization rules and bulk review](#rules-assisted-categorization)
6. [Transaction pagination and complete exports](#better-transaction-search-and-reporting)
7. [Recurring payments and subscriptions](#recurring-payments-and-subscriptions)
8. [Monthly budgets and spending projections](#category-budgets)
9. [Read-only financial insights through MCP](#explain-my-spending)

## P0 — trustworthy trends and data

### [x] Spending trends and category explorer

Turn the current single-month review into a report that shows change over time.

- [x] Add a server-side analytics endpoint accepting a date range, `day | week | month` granularity, account filters, category filters, and cash-flow exclusions.
- [x] Return separate income, expense, and net series; never treat income as category spending.
- [x] Use split allocations in category series while counting each parent transaction once in transaction totals.
- [x] Zero-fill intervals with no activity so the line does not skip dates.
- [x] Add a responsive line chart with day/week/month controls, selectable categories, and a total-spend series.
- [x] Add a previous-period comparison with absolute and percentage change.
- [x] Let users click a point or legend item to open the supporting filtered transactions.
- [x] Store report controls in the URL so the view can be bookmarked and shared locally.
- [x] Add accessible table/text equivalents for every chart.
- [x] Test month/year boundaries, excluded categories, refunds, splits, empty intervals, and a zero-value prior period.

**Done when:** a user can compare category spending month-to-month or day-to-day, and every plotted value reconciles with its supporting transactions.

### Duplicate-safe, auditable imports

Import review checks for likely duplicates in the file and in the ledger. Import history records the outcome and lets users undo a completed batch.

- [x] Add an import-batch record containing filename, account, timestamp, source row count, accepted rows, duplicates, failures, and status.
- [x] Define a stable transaction fingerprint using account, date, normalized description, and amount, with an escape hatch for legitimate duplicates.
- [x] Mark likely duplicates and unknown categories in the preview before saving.
- [x] Let the user include an individually reviewed duplicate.
- [x] Add an “undo import” action that deletes only the selected batch.
- [x] Add repository and UI tests for re-import, rollback, override, and undo behavior.

**Done when:** importing the same statement twice adds no unreviewed duplicates and a mistaken batch can be reversed safely.

### Strict CSV validation

- [x] Reject blank amounts and ambiguous number formats. Preserve supported currency and accounting formats.
- [x] Apply the same nonzero, precision and amount limits to preview, import API and manual entry.
- [x] Parse dates using an explicit format and reject invalid calendar dates before conversion.
- [x] Report missing or extra fields, duplicate headers and unclosed quotes with source row numbers.
- [x] Protect the required Uncategorized category from renaming as well as deletion.
- [x] Add parser, API and preview tests for blank amounts, 12,34, 02/30/2026 and malformed rows.

**Done when:** users can identify and correct invalid rows before saving, and the API rejects invalid transactions without partially writing a batch.

### Accurate account balances and reconciliation

Current balances are the sum of imported activity, which is only correct when history begins at a true zero balance.

- [ ] Add opening balance and opening-balance date to each account.
- [ ] Add an “as of” balance view.
- [ ] Support statement reconciliation with statement ending date and ending balance.
- [ ] Show cleared, uncleared, and reconciled states without changing transaction amounts.
- [ ] Treat transfers explicitly so moving money between owned accounts does not distort cash flow or net worth.
- [ ] Add balance-history snapshots for net-worth trend charts.

**Done when:** an account can be reconciled to a statement and its displayed balance has an explainable start date and calculation.

### Automatic backups and recovery

- [ ] Schedule daily SQLite backups with configurable retention and an optional off-device destination.
- [ ] Check backup integrity before pruning older copies. Show the last successful backup and any failures.
- [ ] Add a restore flow in Admin that checks integrity and schema compatibility and creates a fresh safety backup before replacing data.
- [ ] Test restoration into a temporary database, including splits, tags and valuations. Verify that failed restores preserve the original database.

**Done when:** a scheduled backup restores the same balances and record counts, and a corrupt backup leaves the live data intact.

## P1 — less manual work and better planning

### Rules-assisted categorization

Build on the existing categorization queue with automation users can understand and correct.

- [ ] Preserve the original bank description and add a normalized merchant name.
- [ ] Add ordered rules such as “description contains X and account is Y → category Z.”
- [ ] Preview matching transactions before enabling a rule. Apply exact merchant matches and ordered rules.
- [ ] Show why each category was suggested and provide confidence states: auto-apply, review, or no suggestion.
- [ ] Add bulk accept/edit to the categorization queue.
- [ ] Offer “apply this choice to similar uncategorized transactions.”
- [ ] Record accepted and rejected suggestions for evaluation.

### Category budgets

- [ ] Create monthly category budgets with optional rollover.
- [ ] Show spent, remaining, and projected end-of-month spend.
- [ ] Link each budget to the transactions behind its spending total.
- [ ] Overlay budgets on monthly and trend reports.
- [ ] Add configurable, non-intrusive threshold alerts.
- [ ] Define behavior for refunds, split transactions, excluded categories, and mid-month budget edits.

### Recurring payments and subscriptions

- [ ] Detect repeated merchants using normalized descriptions, cadence, and amount tolerance.
- [ ] Let users confirm, dismiss, or edit a proposed recurring series.
- [ ] Show upcoming expected charges and total monthly commitments.
- [ ] Flag price increases, possible duplicate subscriptions, and missing expected charges.
- [ ] Link every alert to the transactions that caused it.

### [ ] Home dashboard

- [x] Add a dedicated responsive overview at `/` and move transaction search to `/transactions` with legacy filter redirects.
- [x] Show manual wealth separately from ledger balances, month-to-date income/outflow/net, savings rate, six-month cash flow, top categories, recent allocations, and categorization queue.

- [ ] Add budget status and upcoming recurring charges once these models exist.
- [ ] Add “what changed” cards for the largest category and merchant deltas.
- [ ] Show net-worth history after balance snapshots exist.
- [ ] Make every card a drill-down, not a dead-end metric.

### Better transaction search and reporting

- [x] Add case-insensitive description/merchant-text search.
- [ ] Add minimum/maximum amount filters.
- [ ] Replace the hard 1,000-row limit with cursor pagination and server-side sorting.
- [ ] Show total matches and test pagination and export with over 1,000 matches, including same-day splits.
- [ ] Export the complete server-filtered result rather than only the rows loaded in the browser.
- [ ] Add saved reports such as “Dining this quarter.”
- [x] Persist search filters in the URL.

## P1 experiment — MCP finance integration (Mastra spike superseded)

Spearmint now exposes authenticated, typed MCP tools and delegates reasoning to the user's AI client. The former embedded Mastra agent was removed to keep the Raspberry Pi runtime small.

### MCP tools and runtime

- [x] Add a Streamable HTTP MCP endpoint with bearer authentication and typed finance tools.
- [x] Keep MCP inside Nitro so the Pi runs one application process and one SQLite owner.
- [x] Remove Mastra and remote-model configuration from the Pi runtime.
- [ ] Build typed, read-only tools for cash-flow totals, period comparisons, category breakdowns, top merchants, recurring candidates, and transaction lookup.
- [x] Call repository/analytics functions through narrow service interfaces; do not give the agent access to the Admin SQL console or unrestricted SQL.
- [ ] Keep the provider configurable and state clearly whether transaction data leaves the local machine.
- [ ] Add tool-call limits, timeouts, prompt-injection defenses, sensitive-data redaction, and audit logs.

### Explain my spending

- [ ] Answer questions such as “Why was dining higher this month?” and “Which unusual charges should I review?”
- [ ] Require every numeric claim to reference tool output, the analyzed date range, and supporting transaction IDs.
- [ ] Show an AI-generated label and a compact list of sources in the UI.
- [ ] Keep analysis tools read-only and separate from pending category suggestions.
- [ ] Create a versioned evaluation set with at least 25 questions covering splits, transfers, refunds, empty periods, excluded categories, and adversarial text in merchant descriptions.
- [ ] Track numeric correctness, citation correctness, tool failures, latency, and model cost.

**Go/no-go criteria:** continue only if numeric and citation accuracy meet an agreed threshold and users complete insight tasks faster than with the normal reports.

The current MCP write surface only stores revision-checked pending suggestions; accepting an official category remains a user action.

## P2 — deeper personal-finance workflows

### [ ] Assets and liabilities tracking

- [x] Manual positions and dated valuations, as-of net worth independently of the transaction ledger.
- [ ] Combined reconciled net worth, linked asset/debt equity, valuation charts and retirement workflows.

### [ ] Transaction tags and projects

- [x] Flat reusable tags, multiple tags per saved allocation, search filter and CSV export.
- [ ] Tag administration, groups, bulk assignment, project metadata, analytics and assistant support.

### [ ] Goals and forecasting

- [ ] Add savings goals with target amounts, dates, and progress.
- [ ] Forecast end-of-month cash flow from confirmed recurring items and observed income.
- [ ] Show assumptions and confidence; never present forecasts as posted transactions.

### [ ] Refunds, reimbursements, and linked transfers

- [ ] Link a refund or reimbursement to its original expense.
- [ ] Match both sides of an account transfer and exclude the pair from cash-flow totals.
- [ ] Surface unmatched or one-sided transfers for review.

### Data portability

- [ ] Export accounts, categories, rules, budgets, and transactions in a documented portable format.

### [ ] Privacy and multi-user readiness

- [ ] Add data-retention and deletion controls before any hosted or multi-user release.
- [ ] Define currency and timezone per account before offering multi-currency reporting.

## Engineering foundations

- [ ] Replace startup-only schema patches with versioned database migrations and rollback guidance.
- [x] Add repository and analytics integration tests against in-memory SQLite databases.
- [x] Prevent start dates after end dates in transaction and analytics filters.
- [ ] Add indexes based on measured query plans for text search, fingerprints, and trend aggregation.
- [ ] Decide whether the Admin SQL console is a development-only tool or a supported product feature, then gate it accordingly.
- [ ] Add structured application logs without transaction descriptions or secrets.
- [ ] Add browser-level tests for import, categorization, split editing, and monthly reporting.

## Completed

### [x] Split-transaction support

- [x] Divide a transaction into multiple category allocations with optional descriptions.
- [x] Require allocation amounts to equal the original transaction total.
- [x] Manage allocations from transaction detail.
- [x] Use allocations in category totals while preserving the parent transaction and account balance.
