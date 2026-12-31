<script setup lang="ts">
import type { Account, Category, Tag, Transaction, TransactionFilters } from '#shared/types'
import { transactionFiltersFromQuery, transactionFiltersToQuery } from '#shared/transaction-filters'
import { transactionAmountError } from '#shared/transaction-validation'
import { downloadCsv, toDateInputValue } from '#shared/utils'

useHead({ title: 'Search transactions' })

const api = useSpearmintApi()
const toast = useToast()
const { formatCurrency } = useFormatters()
const route = useRoute()

const accounts = ref<Account[]>([])
const categories = ref<Category[]>([])
const tags = ref<Tag[]>([])
const transactions = ref<Transaction[]>([])
const loading = ref(true)
const loadError = ref('')
const idSearch = ref('')
const filters = reactive<TransactionFilters>({
  description: '',
  accountId: '',
  categoryId: '',
  tagId: '',
  startDate: '',
  endDate: ''
})
const sortDirection = ref<'desc' | 'asc'>('desc')
const showCreateForm = ref(false)
const creating = ref(false)
const routeReady = ref(false)
const transactionDraft = reactive({
  date: toDateInputValue(new Date()),
  accountId: '',
  amount: '',
  categoryId: '',
  description: ''
})

const sortedTransactions = computed(() => [...transactions.value].sort((a, b) => {
  const direction = sortDirection.value === 'desc' ? -1 : 1
  return a.date.localeCompare(b.date) * direction
}))

const total = computed(() => transactions.value.reduce((sum, item) => sum + item.amount, 0))
const transactionCount = computed(() => new Set(transactions.value.map(item => item.transactionId)).size)

async function loadTransactions() {
  loading.value = true
  loadError.value = ''
  try {
    transactions.value = await api.transactions.all(filters)
  } catch (error) {
    loadError.value = getErrorMessage(error)
  } finally {
    loading.value = false
  }
}

function getErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Unable to load transactions.'
}

function searchById() {
  const id = Number(idSearch.value)
  if (!Number.isInteger(id) || id < 1) {
    toast.show('Enter a valid transaction ID.', 'error')
    return
  }
  navigateTo(`/transaction-detail/${id}`)
}

function loadFiltersFromRoute() {
  Object.assign(filters, {
    description: '',
    accountId: '',
    categoryId: '',
    tagId: '',
    startDate: '',
    endDate: '',
    ...transactionFiltersFromQuery(route.query)
  })
}

async function applyFilters() {
  const nextQuery = transactionFiltersToQuery(filters)
  const currentQuery = transactionFiltersToQuery(transactionFiltersFromQuery(route.query))

  if (JSON.stringify(nextQuery) === JSON.stringify(currentQuery)) {
    await loadTransactions()
    return
  }

  await navigateTo({ path: '/transactions', query: nextQuery }, { replace: true })
}

async function clearFilters() {
  filters.description = ''
  filters.accountId = ''
  filters.categoryId = ''
  filters.tagId = ''
  filters.startDate = ''
  filters.endDate = ''
  await applyFilters()
}

function exportTransactions() {
  if (!sortedTransactions.value.length) {
    toast.show('There are no transactions to export.', 'error')
    return
  }

  downloadCsv(`spearmint-transactions-${toDateInputValue(new Date())}.csv`, [
    ['ID', 'Date', 'Account', 'Description', 'Category', 'Amount', 'Tags'],
    ...sortedTransactions.value.map(item => [
      item.id,
      item.date,
      item.account,
      item.description,
      item.category,
      item.amount,
      (item.tags ?? []).map(tag => tag.name).join('; ')
    ])
  ])
  toast.show('Transaction export downloaded.')
}

function setDraftDefaults() {
  transactionDraft.date = toDateInputValue(new Date())
  transactionDraft.accountId = accounts.value[0] ? String(accounts.value[0].id) : ''
  transactionDraft.amount = ''
  transactionDraft.categoryId = String(
    categories.value.find(category => category.name.toLowerCase() === 'uncategorized')?.id
      ?? categories.value[0]?.id
      ?? ''
  )
  transactionDraft.description = ''
}

function toggleCreateForm() {
  showCreateForm.value = !showCreateForm.value
  if (showCreateForm.value) setDraftDefaults()
}

async function submitTransaction() {
  const amount = Number(transactionDraft.amount)
  if (!transactionDraft.accountId || !transactionDraft.categoryId) {
    toast.show('Choose an account and category.', 'error')
    return
  }
  const amountError = transactionAmountError(amount)
  if (amountError) {
    toast.show(amountError, 'error')
    return
  }

  creating.value = true
  try {
    const created = await api.transactions.create({
      date: transactionDraft.date,
      accountId: Number(transactionDraft.accountId),
      amount,
      categoryId: Number(transactionDraft.categoryId),
      description: transactionDraft.description.trim()
    })
    toast.show(`Transaction #${created.id} added.`)
    showCreateForm.value = false
    setDraftDefaults()
    await loadTransactions()
  } catch (error) {
    toast.show(error instanceof Error ? error.message : 'Unable to add the transaction.', 'error')
  } finally {
    creating.value = false
  }
}

watch(() => route.fullPath, async () => {
  if (!routeReady.value) return
  loadFiltersFromRoute()
  await loadTransactions()
})

onMounted(async () => {
  try {
    const [accountData, categoryData, tagData] = await Promise.all([
      api.accounts.all(),
      api.categories.all(),
      $fetch<Tag[]>('/api/tags')
    ])
    accounts.value = accountData
    categories.value = categoryData
    tags.value = tagData
    setDraftDefaults()
  } catch (error) {
    loadError.value = getErrorMessage(error)
  }
  loadFiltersFromRoute()
  routeReady.value = true
  await loadTransactions()
})
</script>

<template>
  <div>
    <PageHeader
      eyebrow="Transaction workspace"
      title="Find the transaction you need."
      description="Search by ID or narrow your history by description, account, category, and date."
    >
      <template #actions>
        <button
          class="button button-primary"
          type="button"
          :aria-expanded="showCreateForm"
          aria-controls="manual-transaction-form"
          @click="toggleCreateForm"
        >
          <span aria-hidden="true">{{ showCreateForm ? '×' : '+' }}</span>
          {{ showCreateForm ? 'Close form' : 'Add transaction' }}
        </button>
        <button class="button button-secondary" type="button" @click="exportTransactions">
          <span aria-hidden="true">↓</span> Export CSV
        </button>
      </template>
    </PageHeader>

    <section
      v-if="showCreateForm"
      id="manual-transaction-form"
      class="card create-card"
      aria-labelledby="create-heading"
    >
      <div class="card-header">
        <div>
          <h2 id="create-heading">Add a transaction</h2>
          <p>Use a negative amount for spending and a positive amount for income or refunds.</p>
        </div>
        <span class="create-icon" aria-hidden="true">+</span>
      </div>
      <form class="card-body" @submit.prevent="submitTransaction">
        <div v-if="!accounts.length || !categories.length" class="create-prerequisite">
          Add at least one account and category in <NuxtLink to="/admin">Admin</NuxtLink> before entering a transaction.
        </div>
        <div class="create-fields">
          <label class="field">
            <span>Date</span>
            <input v-model="transactionDraft.date" class="input" type="date" required>
          </label>
          <label class="field">
            <span>Account</span>
            <select v-model="transactionDraft.accountId" class="select" required>
              <option value="" disabled>Select an account…</option>
              <option v-for="account in accounts" :key="account.id" :value="String(account.id)">{{ account.name }}</option>
            </select>
          </label>
          <label class="field">
            <span>Amount</span>
            <input
              v-model="transactionDraft.amount"
              class="input"
              type="number"
              inputmode="decimal"
              step="0.01"
              placeholder="-42.50"
              required
            >
          </label>
          <label class="field">
            <span>Category</span>
            <select v-model="transactionDraft.categoryId" class="select" required>
              <option value="" disabled>Select a category…</option>
              <option v-for="category in categories" :key="category.id" :value="String(category.id)">{{ category.name }}</option>
            </select>
          </label>
          <label class="field description-field">
            <span>Description</span>
            <input
              v-model="transactionDraft.description"
              class="input"
              maxlength="1000"
              placeholder="Merchant or note"
            >
          </label>
        </div>
        <div class="form-actions">
          <button
            class="button button-primary"
            type="submit"
            :disabled="creating || !accounts.length || !categories.length"
          >
            {{ creating ? 'Adding transaction…' : 'Add transaction' }}
          </button>
          <button class="button button-secondary" type="button" :disabled="creating" @click="toggleCreateForm">Cancel</button>
        </div>
      </form>
    </section>

    <section class="card search-card" aria-labelledby="search-heading">
      <div class="card-body">
        <h2 id="search-heading" class="section-title">Search and filters</h2>
        <form class="id-search" @submit.prevent="searchById">
          <label class="field">
            <span>Transaction ID</span>
            <input v-model="idSearch" class="input" inputmode="numeric" min="1" type="number" placeholder="e.g. 1842">
          </label>
          <button class="button button-primary" type="submit">Open transaction</button>
        </form>

        <div class="divider" />

        <form @submit.prevent="applyFilters">
          <div class="form-row">
            <label class="field description-filter">
              <span>Description or merchant</span>
              <input
                v-model="filters.description"
                class="input"
                type="search"
                maxlength="200"
                placeholder="e.g. coffee shop"
              >
            </label>
            <label class="field">
              <span>Account</span>
              <select v-model="filters.accountId" class="select">
                <option value="">All accounts</option>
                <option v-for="account in accounts" :key="account.id" :value="account.id">{{ account.name }}</option>
              </select>
            </label>
            <label class="field">
              <span>Category</span>
              <select v-model="filters.categoryId" class="select">
                <option value="">All categories</option>
                <option v-for="category in categories" :key="category.id" :value="category.id">{{ category.name }}</option>
              </select>
            </label>
            <label class="field">
              <span>Tag</span>
              <select v-model="filters.tagId" class="select">
                <option value="">All tags</option>
                <option v-for="tag in tags" :key="tag.id" :value="String(tag.id)">{{ tag.name }}</option>
              </select>
            </label>
            <label class="field">
              <span>Start date</span>
              <input v-model="filters.startDate" class="input" type="date">
            </label>
            <label class="field">
              <span>End date</span>
              <input v-model="filters.endDate" class="input" type="date">
            </label>
          </div>
          <div class="form-actions">
            <button class="button button-primary" type="submit">Apply filters</button>
            <button class="button button-secondary" type="button" @click="clearFilters">Clear</button>
          </div>
        </form>
      </div>
    </section>

    <section class="card results-card" aria-labelledby="results-heading">
      <div class="card-header toolbar">
        <div>
          <h2 id="results-heading">Transactions</h2>
          <p class="results-count">
            {{ transactionCount }} {{ transactionCount === 1 ? 'transaction' : 'transactions' }}
            <template v-if="transactions.length !== transactionCount"> · {{ transactions.length }} allocations</template>
          </p>
        </div>
        <div class="toolbar-group">
          <span class="total-label">Net total</span>
          <strong :class="total >= 0 ? 'amount-positive' : 'amount-negative'">{{ formatCurrency(total) }}</strong>
          <button class="button button-secondary button-small" type="button" @click="sortDirection = sortDirection === 'desc' ? 'asc' : 'desc'">
            Date {{ sortDirection === 'desc' ? '↓' : '↑' }}
          </button>
        </div>
      </div>

      <LoadingState v-if="loading" label="Loading transactions…" />
      <StatePanel v-else-if="loadError" tone="error" title="Transactions could not be loaded" :message="loadError">
        <button class="button button-secondary button-small" type="button" @click="loadTransactions">Try again</button>
      </StatePanel>
      <StatePanel
        v-else-if="!transactions.length"
        title="No transactions found"
        message="Try widening the date range or clearing one of the filters."
      />
      <TransactionTable v-else :transactions="sortedTransactions" />
    </section>
  </div>
</template>

<style scoped>
.create-card { margin-bottom: 1.25rem; overflow: hidden; }
.create-card .card-header p { margin: .15rem 0 0; color: var(--muted); font-size: .78rem; }
.create-icon { display: grid; width: 2.3rem; aspect-ratio: 1; place-items: center; border-radius: .7rem; background: var(--mint-50); color: var(--mint-700); font-size: 1.25rem; font-weight: 900; }
.create-fields { display: grid; grid-template-columns: minmax(9rem, .7fr) minmax(11rem, 1fr) minmax(9rem, .7fr) minmax(11rem, 1fr); gap: 1rem; }
.description-field { grid-column: 1 / -1; }
.create-prerequisite { margin-bottom: 1rem; padding: .85rem 1rem; border: 1px solid #fecdd3; border-radius: var(--radius-sm); background: var(--danger-soft); color: var(--danger); font-size: .84rem; }
.create-prerequisite a { font-weight: 800; }
.search-card { margin-bottom: 1.25rem; }
.section-title { margin: 0 0 1rem; font-size: 1rem; }
.id-search { display: grid; grid-template-columns: minmax(200px, 360px) auto; align-items: end; gap: .75rem; }
.description-filter { grid-column: 1 / -1; }
.results-card { overflow: hidden; }
.results-count { margin: .15rem 0 0; color: var(--muted); font-size: .78rem; }
.total-label { color: var(--muted); font-size: .72rem; font-weight: 750; letter-spacing: .07em; text-transform: uppercase; }
@media (max-width: 560px) {
  .id-search { grid-template-columns: 1fr; }
}
@media (max-width: 900px) {
  .create-fields { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 560px) {
  .create-fields { grid-template-columns: 1fr; }
  .description-field { grid-column: auto; }
}
</style>
