<script setup lang="ts">
import type { Account, Category, ImportResult, ImportTransaction } from '#shared/types'
import { guessColumn, parseCsv, validateCsvTransaction, type CsvDateFormat, type CsvIssue } from '#shared/csv'
import { computed, ref, useTemplateRef } from 'vue'
import { useSpearmintApi } from '../composables/useSpearmintApi'
import { useToast } from '../composables/useToast'
import { useFormatters } from '../composables/useFormatters'

useHead({ title: 'Import transactions' })

const api = useSpearmintApi()
const toast = useToast()
const { formatCurrency, formatDate } = useFormatters()
const input = useTemplateRef<HTMLInputElement>('fileInput')
const step = ref<1 | 2 | 3>(1)
const fileName = ref('')
const fileSize = ref('')
const headers = ref<string[]>([])
const rows = ref<string[][]>([])
const sourceLines = ref<number[]>([])
const fileIssues = ref<CsvIssue[]>([])
const readingFile = ref(false)
const dateFormat = ref<CsvDateFormat | ''>('iso')
const accounts = ref<Account[]>([])
const categories = ref<Category[]>([])
const accountId = ref<number | ''>('')
const dateColumn = ref('')
const amountColumn = ref('')
const descriptionColumn = ref('')
const categoryColumn = ref('')
const importing = ref(false)
const checking = ref(false)
const importResult = ref<ImportResult | null>(null)
const requestId = ref('')
const duplicateRows = ref(new Set<number>())
const includedDuplicates = ref<number[]>([])
const historyRefreshCount = ref(0)
const dragActive = ref(false)
let fileVersion = 0

const headerIndex = computed(() => new Map(headers.value.map((header, index) => [header, index])))
const categoryMap = computed(() => new Map(categories.value.map(category => [category.name.toLowerCase(), category.id])))
const uncategorized = computed(() => categories.value.find(category => category.name.toLowerCase() === 'uncategorized'))

const convertedRows = computed(() => rows.value.map((row, index) => {
  const { transaction, errors } = validateCsvTransaction({
    date: valueAt(row, dateColumn.value),
    amount: valueAt(row, amountColumn.value),
    description: valueAt(row, descriptionColumn.value)
  }, dateFormat.value || 'iso')
  const categoryName = categoryColumn.value ? valueAt(row, categoryColumn.value).trim() : ''
  const categoryId = categoryName ? categoryMap.value.get(categoryName.toLowerCase()) : uncategorized.value?.id
  return {
    line: sourceLines.value[index]!,
    errors,
    transaction: transaction
      ? {
          ...transaction,
          categoryId
        } satisfies ImportTransaction
      : null,
    categoryName: categoryId
      ? categories.value.find(category => category.id === categoryId)?.name ?? 'Uncategorized'
      : 'Uncategorized',
    unknownCategoryName: categoryName && !categoryId ? categoryName : ''
  }
}))

const validRows = computed(() => convertedRows.value
  .flatMap(row => row.transaction ? [{ ...row, transaction: row.transaction }] : []))
const invalidCount = computed(() => convertedRows.value.length - validRows.value.length)
const visibleRows = computed(() => convertedRows.value
  .map(row => ({ ...row, duplicate: duplicateRows.value.has(row.line) }))
  .filter((row, index) => index < 10 || row.duplicate || row.unknownCategoryName || !row.transaction))
const selectedRows = computed(() => {
  const included = new Set(includedDuplicates.value)
  return validRows.value.filter(row => !duplicateRows.value.has(row.line) || included.has(row.line))
})
const total = computed(() => selectedRows.value.reduce((sum, row) => sum + row.transaction.amount, 0))
const dateRange = computed(() => {
  const dates = selectedRows.value.map(row => row.transaction.date).sort()
  if (!dates.length) return '—'
  return dates[0] === dates.at(-1)
    ? formatDate(dates[0]!)
    : `${formatDate(dates[0]!)} – ${formatDate(dates.at(-1)!)}`
})

function valueAt(row: string[], header: string) {
  const index = headerIndex.value.get(header)
  return index === undefined ? '' : row[index] ?? ''
}

async function acceptFile(file?: File) {
  if (!file) return
  if (!file.name.toLowerCase().endsWith('.csv')) {
    toast.show('Choose a CSV file.', 'error')
    return
  }
  const version = ++fileVersion
  readingFile.value = true
  let content: string
  try {
    content = await file.text()
  } catch {
    if (version === fileVersion) toast.show('Unable to read this CSV file.', 'error')
    return
  } finally {
    if (version === fileVersion) readingFile.value = false
  }
  if (version !== fileVersion) return
  const parsed = parseCsv(content)
  fileName.value = file.name
  fileSize.value = `${(file.size / 1024).toFixed(1)} KB`
  headers.value = parsed.headers
  rows.value = parsed.rows
  sourceLines.value = parsed.rowLines
  fileIssues.value = parsed.issues
  if (!parsed.issues.length && !parsed.rows.length) {
    fileIssues.value = [{ line: 1, message: 'The CSV file does not contain any data rows.' }]
  }
  dateColumn.value = guessColumn(parsed.headers, ['date', 'transaction date', 'posted date'])
  dateFormat.value = valueAt(parsed.rows[0] ?? [], dateColumn.value).includes('/')
    ? ''
    : 'iso'
  amountColumn.value = guessColumn(parsed.headers, ['amount', 'transaction amount'])
  descriptionColumn.value = guessColumn(parsed.headers, ['description', 'memo', 'merchant', 'name'])
  categoryColumn.value = guessColumn(parsed.headers, ['category', 'transaction category'])
}

function onFileChange(event: Event) {
  const target = event.target as HTMLInputElement
  acceptFile(target.files?.[0])
}

function onDrop(event: DragEvent) {
  dragActive.value = false
  acceptFile(event.dataTransfer?.files[0])
}

async function goToMapping() {
  if (readingFile.value || !rows.value.length || fileIssues.value.length) return
  if (!accounts.value.length || !categories.value.length) {
    try {
      [accounts.value, categories.value] = await Promise.all([api.accounts.all(), api.categories.all()])
    } catch (error) {
      toast.show(error instanceof Error ? error.message : 'Unable to load accounts and categories.', 'error')
      return
    }
  }
  if (!uncategorized.value) {
    toast.show('Create an “Uncategorized” category before importing.', 'error')
    return
  }
  step.value = 2
}

async function goToPreview() {
  const account = accountId.value
  if (checking.value) return
  if (account === '' || !dateColumn.value || !amountColumn.value || !descriptionColumn.value || !dateFormat.value) {
    toast.show('Select an account, map the required columns, and choose the date format.', 'error')
    return
  }
  if (invalidCount.value) {
    requestId.value = ''
    duplicateRows.value = new Set()
    includedDuplicates.value = []
    step.value = 3
    return
  }
  const reviewRows = validRows.value
  checking.value = true
  try {
    const preview = await api.transactions.previewImport({
      accountId: account,
      transactions: reviewRows.map(row => row.transaction)
    })
    if (account !== accountId.value || reviewRows !== validRows.value) return
    requestId.value = preview.requestId
    duplicateRows.value = new Set(reviewRows.flatMap((row, index) => preview.duplicates[index] ? [row.line] : []))
    includedDuplicates.value = []
    step.value = 3
  } catch (error) {
    toast.show(error instanceof Error ? error.message : 'The duplicate check could not be completed.', 'error')
  } finally {
    checking.value = false
  }
}

async function executeImport() {
  if (accountId.value === '' || importing.value || invalidCount.value || !requestId.value) return
  importing.value = true
  try {
    const included = new Set(includedDuplicates.value)
    const result = await api.transactions.import({
      accountId: accountId.value,
      filename: fileName.value,
      sourceRowCount: rows.value.length,
      requestId: requestId.value,
      transactions: validRows.value.map(row => ({ ...row.transaction, allowDuplicate: included.has(row.line) }))
    })
    importResult.value = result
    toast.show(`Imported ${result.imported} transactions.`)
  } catch (error) {
    toast.show(error instanceof Error ? error.message : 'The import could not be completed.', 'error')
  } finally {
    historyRefreshCount.value += 1
    importing.value = false
  }
}

function reset() {
  step.value = 1
  fileName.value = ''
  fileSize.value = ''
  headers.value = []
  rows.value = []
  sourceLines.value = []
  fileIssues.value = []
  dateFormat.value = 'iso'
  accountId.value = ''
  dateColumn.value = ''
  amountColumn.value = ''
  descriptionColumn.value = ''
  categoryColumn.value = ''
  importResult.value = null
  requestId.value = ''
  duplicateRows.value = new Set()
  includedDuplicates.value = []
  if (input.value) input.value.value = ''
}
</script>

<template>
  <div>
    <PageHeader
      eyebrow="CSV intake"
      title="Bring your transaction history with you."
      description="Upload, map, and review a CSV before anything is written to your accounts."
    />

    <ol class="steps" aria-label="Import progress">
      <li v-for="item in 3" :key="item" :class="{ active: step === item, complete: step > item }">
        <span>{{ step > item ? '✓' : item }}</span>
        {{ item === 1 ? 'Upload' : item === 2 ? 'Map columns' : 'Review & import' }}
      </li>
    </ol>

    <section v-if="step === 1" class="card import-card" aria-labelledby="upload-heading">
      <div class="card-header">
        <h2 id="upload-heading">Choose a CSV file</h2>
      </div>
      <div class="card-body">
        <button
          :class="['drop-zone', { active: dragActive }]"
          type="button"
          @click="input?.click()"
          @dragenter.prevent="dragActive = true"
          @dragover.prevent="dragActive = true"
          @dragleave.prevent="dragActive = false"
          @drop.prevent="onDrop"
        >
          <span class="upload-icon" aria-hidden="true">↥</span>
          <strong>{{ fileName || 'Drop your CSV here' }}</strong>
          <span>{{ fileName ? `${fileSize} · Click to replace` : 'or click to browse your device' }}</span>
        </button>
        <input ref="fileInput" class="sr-only" type="file" accept=".csv,text/csv" @change="onFileChange">
        <div class="upload-note">
          <strong>What you’ll need</strong>
          <p>A header row plus columns for date, amount, and description. Categories are optional.</p>
        </div>
        <div v-if="fileIssues.length" class="upload-note" role="alert">
          <strong>Fix these CSV issues and upload the corrected file.</strong>
          <ul>
            <li v-for="(issue, index) in fileIssues" :key="index">Line {{ issue.line }}. {{ issue.message }}</li>
          </ul>
        </div>
        <div class="form-actions">
          <button class="button button-primary" type="button" :disabled="readingFile || !rows.length || !!fileIssues.length" @click="goToMapping">Map columns →</button>
        </div>
      </div>
    </section>

    <section v-else-if="step === 2" class="card import-card" aria-labelledby="mapping-heading">
      <div class="card-header">
        <div>
          <h2 id="mapping-heading">Map your columns</h2>
          <p>{{ rows.length }} rows found in {{ fileName }}</p>
        </div>
      </div>
      <div class="card-body">
        <label class="field account-field">
          <span>Import into account</span>
          <select v-model="accountId" class="select" required>
            <option value="" disabled>Select an account…</option>
            <option v-for="account in accounts" :key="account.id" :value="account.id">{{ account.name }} · {{ account.type }}</option>
          </select>
        </label>
        <div class="form-row mapping-grid">
          <label class="field">
            <span>Date column</span>
            <select v-model="dateColumn" class="select">
              <option value="" disabled>Select a column…</option>
              <option v-for="header in headers" :key="header" :value="header">{{ header }}</option>
            </select>
          </label>
          <label class="field">
            <span>Amount column</span>
            <select v-model="amountColumn" class="select">
              <option value="" disabled>Select a column…</option>
              <option v-for="header in headers" :key="header" :value="header">{{ header }}</option>
            </select>
          </label>
          <label class="field">
            <span>Date format</span>
            <select v-model="dateFormat" class="select">
              <option value="" disabled>Select a format…</option>
              <option value="iso">Year-month-day (YYYY-MM-DD)</option>
              <option value="mdy">Month/day/year (M/D/YYYY)</option>
              <option value="dmy">Day/month/year (D/M/YYYY)</option>
            </select>
          </label>
          <label class="field">
            <span>Description column</span>
            <select v-model="descriptionColumn" class="select">
              <option value="" disabled>Select a column…</option>
              <option v-for="header in headers" :key="header" :value="header">{{ header }}</option>
            </select>
          </label>
          <label class="field">
            <span>Category column (optional)</span>
            <select v-model="categoryColumn" class="select">
              <option value="">Use Uncategorized</option>
              <option v-for="header in headers" :key="header" :value="header">{{ header }}</option>
            </select>
          </label>
        </div>
        <div class="form-actions">
          <button class="button button-secondary" type="button" :disabled="checking" @click="step = 1">← Back</button>
          <button class="button button-primary" type="button" :disabled="checking" @click="goToPreview">
            {{ checking ? 'Checking for duplicates…' : 'Review import →' }}
          </button>
        </div>
      </div>
    </section>

    <section v-else class="card import-card" aria-labelledby="preview-heading">
      <div class="card-header">
        <div>
          <h2 id="preview-heading">{{ importResult ? 'Import complete' : 'Review before importing' }}</h2>
          <p v-if="!importResult && invalidCount" role="alert">Fix the highlighted rows or adjust the mapping before importing.</p>
          <p v-if="!importResult && duplicateRows.size">Likely duplicates are skipped unless you include them individually.</p>
        </div>
      </div>

      <div v-if="importResult" class="success-result">
        <span aria-hidden="true">✓</span>
        <h3>{{ importResult.imported }} transactions imported</h3>
        <p>{{ importResult.duplicates }} duplicates skipped</p>
        <div class="form-actions">
          <NuxtLink v-if="importResult.imported" class="button button-primary" to="/transactions">View transactions</NuxtLink>
          <button class="button button-secondary" type="button" @click="reset">Import another file</button>
        </div>
      </div>

      <template v-else>
        <div class="stat-grid preview-stats">
          <article class="stat">
            <div class="stat-label">Selected rows</div>
            <div class="stat-value">{{ selectedRows.length }}</div>
          </article>
          <article class="stat">
            <div class="stat-label">Rows with errors</div>
            <div class="stat-value">{{ invalidCount }}</div>
          </article>
          <article class="stat">
            <div class="stat-label">Net amount</div>
            <div class="stat-value">{{ formatCurrency(total) }}</div>
          </article>
          <article class="stat">
            <div class="stat-label">Date range</div>
            <div class="stat-value date-value">{{ dateRange }}</div>
          </article>
        </div>
        <ImportReviewRows
          v-model:included="includedDuplicates"
          :rows="visibleRows"
          :importing="importing"
          :format-date="formatDate"
          :format-currency="formatCurrency"
        />
        <div class="card-body review-actions">
          <button class="button button-secondary" type="button" :disabled="importing" @click="step = 2">← Back</button>
          <button class="button button-success" type="button" :disabled="importing || !!invalidCount || !requestId" @click="executeImport">
            {{ importing ? 'Importing…' : selectedRows.length ? `Import ${selectedRows.length} transactions` : 'Finish review' }}
          </button>
        </div>
      </template>
    </section>
    <ImportBatchHistory :refresh-count="historyRefreshCount" />
  </div>
</template>

<style scoped>
.steps { display: grid; grid-template-columns: repeat(3, 1fr); max-width: 48rem; margin: 0 0 1.5rem; padding: 0; list-style: none; }
.steps li { position: relative; display: flex; align-items: center; gap: .5rem; color: var(--muted); font-size: .8rem; font-weight: 700; }
.steps li::after { content: ''; height: 1px; flex: 1; margin-inline: .65rem; background: var(--line); }
.steps li:last-child::after { display: none; }
.steps span { display: grid; width: 1.75rem; aspect-ratio: 1; place-items: center; border: 1px solid var(--line); border-radius: 50%; background: white; font-size: .7rem; }
.steps li.active { color: var(--mint-800); }
.steps li.active span, .steps li.complete span { border-color: var(--mint-600); background: var(--mint-700); color: white; }
.import-card { max-width: 68rem; overflow: hidden; }
.card-header p { margin: .2rem 0 0; color: var(--muted); font-size: .76rem; }
.drop-zone { display: grid; width: 100%; min-height: 17rem; place-items: center; align-content: center; gap: .45rem; border: 1.5px dashed #9ccbc2; border-radius: var(--radius); background: var(--mint-50); color: var(--ink); cursor: pointer; }
.drop-zone:hover, .drop-zone.active { border-color: var(--mint-600); background: #e2fbf6; }
.drop-zone > span:last-child { color: var(--muted); font-size: .82rem; }
.upload-icon { display: grid; width: 3.2rem; aspect-ratio: 1; margin-bottom: .4rem; place-items: center; border-radius: 1rem; background: white; color: var(--mint-700); box-shadow: var(--shadow-sm); font-size: 1.5rem; }
.upload-note { margin-top: 1rem; padding: 1rem; border-left: 3px solid var(--mint-500); background: #fbfdfc; }
.upload-note p { margin: .2rem 0 0; color: var(--muted); font-size: .82rem; }
.account-field { max-width: 30rem; margin-bottom: 1.5rem; }
.mapping-grid { grid-template-columns: repeat(2, 1fr); }
.preview-stats { padding: 1.25rem; }
.date-value { font-size: 1rem; letter-spacing: -.02em; }
.review-actions { display: flex; justify-content: space-between; gap: 1rem; border-top: 1px solid var(--line); }
.success-result { display: grid; min-height: 24rem; place-items: center; align-content: center; padding: 2rem; text-align: center; }
.success-result > span { display: grid; width: 4rem; aspect-ratio: 1; place-items: center; border-radius: 50%; background: var(--mint-100); color: var(--mint-800); font-size: 1.7rem; font-weight: 900; }
.success-result h3 { margin: 1rem 0 .25rem; font-size: 1.5rem; }
.success-result p { margin: 0; color: var(--muted); }
@media (max-width: 650px) {
  .steps li { font-size: 0; }
  .steps li span { font-size: .7rem; }
  .mapping-grid { grid-template-columns: 1fr; }
  .review-actions { flex-direction: column; }
}
</style>
