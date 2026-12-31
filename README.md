# Spearmint

Spearmint is a private Nuxt 4, Vue 3, and TypeScript personal-finance workspace.
It stores data in a local SQLite file and exposes an authenticated MCP server so
a user-chosen AI client can read finance data and submit category suggestions.

## Features

- Home dashboard with monthly cash flow, six-month history, top spending categories, recent allocations and review queue
- Search, filter, sort, edit, split, and export transactions at `/transactions`
- Review uncategorized transactions and revision-safe AI category suggestions
- Account balances, monthly spending, cash flow, and comparison trends
- Manual asset and liability valuations, dated history, and manual net-worth snapshots
- Multiple tags per transaction allocation, tag filter, and CSV export
- CSV import with column mapping and preview
- Account and category administration
- Exact integer-cent financial storage in SQLite
- Responsive, accessible Vue UI with server-side rendering

## Wealth and tags

Wealth tracks manual asset values and outstanding liabilities in the application currency. Enter both as positive values; liabilities are subtracted. Dated values are carried forward until updated. Zero represents a paid-off debt or sold holding. Manual wealth totals are separate from ledger balances; do not count the same holding twice. Tags are separate from categories. Create and assign tags on the detail page, per saved allocation; new splits start untagged. Filter search by one tag and export it with results. Tag groups and project-specific reports are future work. The existing search limit remains unchanged.

## Local development

Prerequisites: Node.js 24 or newer and Corepack.

```bash
cp .env.example .env
pnpm install
pnpm dev
```

Open <http://127.0.0.1:3000>. The database is created at
`./data/spearmint.sqlite` by default.

## Raspberry Pi and Docker

Use a 64-bit Raspberry Pi OS and Docker with the Compose plugin:

```bash
cp .env.example .env
# Edit .env and set NUXT_MCP_BEARER_TOKEN and NUXT_ADMIN_QUERY_KEY.
docker compose up --build -d
```

The web app runs on port 3000. `./data` is mounted into the container, so
rebuilding or replacing the container preserves the SQLite database.

Stop the application without deleting its data:

```bash
docker compose down
```

Back up the `data` directory before moving the installation. Do not expose port
3000 directly to the public internet; use a private LAN or an authenticated VPN.

## Database backups and SQL console

Open **Admin** and choose **Choose folder & create backup**. The downloaded
`.sqlite` file is a consistent online backup containing the complete schema and
data. To restore it, stop Spearmint, preserve the current database as a fallback,
place the backup at the configured `NUXT_DATABASE_PATH`, and restart the app.

Set a long, unique `NUXT_ADMIN_QUERY_KEY` in `.env` to enable the Admin SQL console.
It accepts one SQLite statement at a time and displays at most 500 rows. Queries
run with SQLite's `query_only` protection unless write mode is explicitly enabled.

SQLite uses WAL mode, foreign-key enforcement, a five-second busy timeout, and
serialized transactions. Spearmint is intended to run as one application process
against its database file; do not share the file over a network filesystem.

## MCP access on a trusted LAN

Set a separate random bearer token of at least 32 characters. MCP stays disabled
when this value is missing or too short:

```env
NUXT_MCP_BEARER_TOKEN=replace-with-a-long-random-secret
```

The Streamable HTTP endpoint is `http://<raspberry-pi-address>:3000/mcp`. A local
ChatGPT desktop or Codex client on the same network can connect directly. In its
`config.toml`, point the client at the Pi and read the token from an environment
variable rather than storing the secret in the file:

```toml
[mcp_servers.spearmint]
url = "http://raspberrypi.local:3000/mcp"
bearer_token_env_var = "SPEARMINT_MCP_TOKEN"
default_tools_approval_mode = "writes"
```

Set `SPEARMINT_MCP_TOKEN` on the client computer to the same value used by
Spearmint. Use the Pi's hostname or LAN address, not `localhost`, unless the MCP
client is running on the Pi itself. Keep port 3000 firewalled to the trusted LAN.
ChatGPT web cannot directly reach a private LAN address; that surface requires a
secure tunnel or public authenticated HTTPS endpoint.

The MCP tools can read accounts, transactions, splits, balances, cash flow,
monthly and category summaries, categorization status, and similar categorized
transactions. The only MCP write stores a pending category suggestion. It cannot
change an official category. Suggestions retain reason, confidence, score,
source/model, timestamps, revision information, resolution state, corrections,
and feedback. Transaction revisions reject late submissions after an edit.

Example request to the connected AI:

> Use Spearmint to process up to 20 pending transactions. List categories first,
> use similar transactions when helpful, and submit pending suggestions with a
> concise reason and confidence. Do not change official categories.

## Quality checks

```bash
pnpm typecheck
pnpm test
pnpm lint
pnpm build
```

The database integration tests use isolated in-memory SQLite databases and run
as part of the normal test suite; no external database service is required.

## Existing PostgreSQL data

The SQLite application does not open PostgreSQL dumps directly. Before replacing
an existing installation, export or migrate its four tables (`account`,
`category`, `transactions`, and `transactiondetails`) while preserving their IDs.
PostgreSQL decimal amounts must be converted to integer cents. Keep the original
database and a verified backup until account balances and row counts agree in the
new installation.
