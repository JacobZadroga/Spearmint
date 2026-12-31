<script setup lang="ts">
import type { AdminQueryResult } from '#shared/types'

interface ApiError {
  data?: { message?: string }
  message?: string
}

const api = useSpearmintApi()
const toast = useToast()
const adminKey = ref('')
const sql = ref(`SELECT
  t.date,
  a.name AS account,
  td.description,
  c.name AS category,
  td.amount / 100.0 AS amount
FROM transactions t
JOIN account a ON a.id = t.account_id
JOIN transactiondetails td ON td.transaction_id = t.id
JOIN category c ON c.id = td.category_id
ORDER BY t.date DESC
LIMIT 25`)
const allowWrite = ref(false)
const running = ref(false)
const result = ref<AdminQueryResult | null>(null)
const errorMessage = ref('')

function formatCell(value: unknown): string {
  if (value === null || value === undefined) return 'NULL'
  if (typeof value === 'object') return JSON.stringify(value)
  return String(value)
}

function apiErrorMessage(error: unknown): string {
  const apiError = error as ApiError
  return apiError.data?.message ?? apiError.message ?? 'The query could not be completed.'
}

async function runQuery() {
  if (running.value || !adminKey.value || !sql.value.trim()) return
  if (allowWrite.value && !confirm('Write mode can permanently change or delete data. Run this query?')) return

  running.value = true
  result.value = null
  errorMessage.value = ''
  try {
    result.value = await api.admin.query(adminKey.value, {
      sql: sql.value,
      allowWrite: allowWrite.value
    })
    toast.show(`${result.value.command} completed in ${result.value.durationMs} ms.`)
  } catch (error) {
    errorMessage.value = apiErrorMessage(error)
  } finally {
    running.value = false
  }
}
</script>

<template>
  <section class="card query-card" aria-labelledby="database-query-heading">
    <div class="query-header">
      <div>
        <p class="eyebrow">Advanced administration</p>
        <h2 id="database-query-heading">SQL console</h2>
        <p>Run one raw SQLite statement at a time. Press Ctrl+Enter to execute.</p>
      </div>
      <span :class="['mode-badge', { dangerous: allowWrite }]">
        {{ allowWrite ? 'Write enabled' : 'Read only' }}
      </span>
    </div>

    <form class="query-form" @submit.prevent="runQuery">
      <label class="field key-field">
        <span>Admin query key</span>
        <input
          v-model="adminKey"
          class="input"
          type="password"
          autocomplete="off"
          placeholder="Enter the key from .env"
          required
        >
      </label>

      <label class="field sql-field">
        <span>SQL statement</span>
        <textarea
          v-model="sql"
          class="textarea sql-editor"
          spellcheck="false"
          maxlength="100000"
          required
          @keydown.ctrl.enter.prevent="runQuery"
        />
      </label>

      <div class="query-actions">
        <label class="write-toggle">
          <input v-model="allowWrite" type="checkbox">
          <span>
            <strong>Allow data changes</strong>
            <small>Required for INSERT, UPDATE, DELETE, and schema changes.</small>
          </span>
        </label>
        <button class="button button-primary" type="submit" :disabled="running || !adminKey || !sql.trim()">
          {{ running ? 'Running…' : 'Run query' }}
        </button>
      </div>
    </form>

    <div v-if="errorMessage" class="query-error" role="alert">
      <strong>Query failed</strong>
      <span>{{ errorMessage }}</span>
    </div>

    <section v-if="result" class="query-result" aria-live="polite">
      <div class="result-summary">
        <strong>{{ result.command }}</strong>
        <span>{{ result.rowCount }} affected or selected · {{ result.durationMs }} ms · {{ result.mode }}</span>
      </div>

      <div v-if="result.fields.length && result.rows.length" class="table-wrap result-table">
        <table>
          <thead>
            <tr>
              <th v-for="field in result.fields" :key="field" scope="col">{{ field }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, rowIndex) in result.rows" :key="rowIndex">
              <td v-for="field in result.fields" :key="field"><code>{{ formatCell(row[field]) }}</code></td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else class="empty-result">The statement completed without returning rows.</p>
      <p v-if="result.truncated" class="result-warning">Showing the first {{ result.returnedRows }} rows.</p>
    </section>

    <aside class="query-safety">
      Read-only mode is the default, and the UI displays at most 500 rows. Stored transaction amounts are integer cents. Create a database backup before using write mode.
    </aside>
  </section>
</template>

<style scoped>
.query-card { overflow: hidden; }
.query-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; padding: 1.4rem 1.5rem; border-bottom: 1px solid var(--line); }
.query-header .eyebrow { margin: 0 0 .35rem; color: var(--mint-700); font-size: .68rem; font-weight: 800; letter-spacing: .14em; text-transform: uppercase; }
.query-header h2 { margin: 0; font-size: 1.45rem; }
.query-header p:last-child { margin: .35rem 0 0; color: var(--muted); font-size: .82rem; }
.mode-badge { flex: 0 0 auto; padding: .35rem .6rem; border-radius: 999px; background: var(--mint-50); color: var(--mint-800); font-size: .68rem; font-weight: 800; letter-spacing: .05em; text-transform: uppercase; }
.mode-badge.dangerous { background: var(--danger-soft); color: var(--danger); }
.query-form { display: grid; grid-template-columns: minmax(14rem, .35fr) minmax(20rem, 1fr); gap: 1rem; padding: 1.5rem; }
.sql-field { grid-column: 1 / -1; }
.sql-editor { min-height: 17rem; font-family: ui-monospace, SFMono-Regular, Consolas, "Liberation Mono", monospace; font-size: .82rem; line-height: 1.55; tab-size: 2; }
.query-actions { grid-column: 1 / -1; display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
.write-toggle { display: flex; align-items: flex-start; gap: .55rem; color: var(--danger); cursor: pointer; }
.write-toggle input { margin-top: .2rem; accent-color: var(--danger); }
.write-toggle span { display: grid; gap: .1rem; }
.write-toggle small { color: var(--muted); font-size: .7rem; }
.query-error { display: grid; gap: .2rem; margin: 0 1.5rem 1.5rem; padding: .9rem 1rem; border: 1px solid #fecdd3; border-radius: var(--radius-sm); background: var(--danger-soft); color: var(--danger); font-size: .8rem; }
.query-result { border-top: 1px solid var(--line); }
.result-summary { display: flex; justify-content: space-between; gap: 1rem; padding: .85rem 1rem; background: #f8fbfa; font-size: .76rem; }
.result-summary span { color: var(--muted); }
.result-table { max-height: 32rem; }
.result-table table { min-width: 40rem; }
.result-table code { font-size: .75rem; white-space: pre-wrap; overflow-wrap: anywhere; }
.empty-result, .result-warning { margin: 0; padding: 1rem 1.5rem; color: var(--muted); font-size: .78rem; }
.result-warning { color: #92400e; background: #fffbeb; }
.query-safety { padding: 1rem 1.5rem; border-top: 1px solid var(--line); background: #fbfdfc; color: var(--muted); font-size: .75rem; line-height: 1.5; }
@media (max-width: 720px) {
  .query-header, .query-actions, .result-summary { align-items: stretch; flex-direction: column; }
  .query-form { grid-template-columns: 1fr; }
  .sql-field, .query-actions { grid-column: auto; }
  .query-actions .button { width: 100%; }
}
</style>
