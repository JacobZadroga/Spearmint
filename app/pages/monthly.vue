<script setup lang="ts">
import type { Category, Transaction } from '#shared/types'
import { cashFlowBreakdown, cashFlowTotals } from '#shared/cash-flow'

type SortOrder = 'date-desc' | 'date-asc' | 'amount-desc' | 'amount-asc'

useHead({ title: 'Monthly view' })

const api = useSpearmintApi()
const { formatCurrency, amountClass } = useFormatters()
const now = new Date()
const month = ref(now.getMonth() + 1)
const year = ref(now.getFullYear())
const transactions = ref<Transaction[]>([])
const categoryOptions = ref<Category[]>([])
const selectedCategoryId = ref<number | ''>('')
const sortOrder = ref<SortOrder>('date-desc')
const loading = ref(true)
const errorMessage = ref('')

const monthNames = new Intl.DateTimeFormat('en-US', { month: 'long' })
const years = Array.from({ length: 11 }, (_, index) => now.getFullYear() - 7 + index)
const title = computed(() => monthNames.format(new Date(year.value, month.value - 1, 1)))
const filteredTransactions = computed(() => selectedCategoryId.value === ''
  ? transactions.value
  : transactions.value.filter(item => item.categoryId === selectedCategoryId.value))
const selectedCategory = computed(() => selectedCategoryId.value === ''
  ? null
  : categoryOptions.value.find(item => item.id === selectedCategoryId.value) ?? null)
const includeExcludedCashFlow = computed(() => selectedCategory.value?.excludeFromCashFlow ?? false)
const sortedTransactions = computed(() => [...filteredTransactions.value].sort((a, b) => {
  switch (sortOrder.value) {
    case 'date-asc':
      return a.date.localeCompare(b.date) || a.id - b.id
    case 'amount-desc':
      return Math.abs(b.amount) - Math.abs(a.amount) || b.date.localeCompare(a.date) || b.id - a.id
    case 'amount-asc':
      return Math.abs(a.amount) - Math.abs(b.amount) || b.date.localeCompare(a.date) || b.id - a.id
    default:
      return b.date.localeCompare(a.date) || b.id - a.id
  }
}))
const totals = computed(() => cashFlowTotals(filteredTransactions.value, {
  includeExcluded: includeExcludedCashFlow.value
}))
const income = computed(() => totals.value.income)
const expenses = computed(() => totals.value.expenses)
const net = computed(() => totals.value.net)
const transactionCount = computed(() => new Set(filteredTransactions.value.map(item => item.transactionId)).size)
const expenseCategories = computed(() => cashFlowBreakdown(filteredTransactions.value, 'expense', {
  includeExcluded: includeExcludedCashFlow.value
}))
const incomeCategories = computed(() => cashFlowBreakdown(filteredTransactions.value, 'income', {
  includeExcluded: includeExcludedCashFlow.value
}))

function monthRange() {
  const start = `${year.value}-${String(month.value).padStart(2, '0')}-01`
  const finalDay = new Date(year.value, month.value, 0).getDate()
  const end = `${year.value}-${String(month.value).padStart(2, '0')}-${finalDay}`
  return { startDate: start, endDate: end }
}

function toggleBreakdownCategory(name: string) {
  const category = categoryOptions.value.find(item => item.name === name)
  if (!category) return
  selectedCategoryId.value = selectedCategoryId.value === category.id ? '' : category.id
}

function isBreakdownCategorySelected(name: string) {
  return categoryOptions.value.some(item => item.name === name && item.id === selectedCategoryId.value)
}

async function load() {
  loading.value = true
  errorMessage.value = ''
  try {
    const requests: [Promise<Transaction[]>, Promise<Category[]>] = [
      api.transactions.all(monthRange()),
      categoryOptions.value.length ? Promise.resolve(categoryOptions.value) : api.categories.all()
    ]
    ;[transactions.value, categoryOptions.value] = await Promise.all(requests)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to load this month.'
  } finally {
    loading.value = false
  }
}

async function moveMonth(delta: number) {
  const date = new Date(year.value, month.value - 1 + delta, 1)
  month.value = date.getMonth() + 1
  year.value = date.getFullYear()
  if (!years.includes(year.value)) years.push(year.value)
  await load()
}

onMounted(load)
</script>

<template>
  <div>
    <PageHeader
      eyebrow="Monthly review"
      :title="`${title} ${year}, at a glance.`"
      description="Understand cash flow and where your spending went."
    >
      <template #actions>
        <button class="icon-button" type="button" aria-label="Previous month" @click="moveMonth(-1)">←</button>
        <label class="sr-only" for="month">Month</label>
        <select id="month" v-model="month" class="select compact-select" @change="load">
          <option v-for="number in 12" :key="number" :value="number">
            {{ monthNames.format(new Date(2024, number - 1, 1)) }}
          </option>
        </select>
        <label class="sr-only" for="year">Year</label>
        <select id="year" v-model="year" class="select compact-select" @change="load">
          <option v-for="option in years.sort()" :key="option" :value="option">{{ option }}</option>
        </select>
        <button class="icon-button" type="button" aria-label="Next month" @click="moveMonth(1)">→</button>
      </template>
    </PageHeader>

    <section class="card report-controls" aria-label="Monthly report controls">
      <label class="field">
        <span>Category</span>
        <select v-model="selectedCategoryId" class="select">
          <option value="">All categories</option>
          <option v-for="category in categoryOptions" :key="category.id" :value="category.id">
            {{ category.name }}
          </option>
        </select>
      </label>
      <label class="field">
        <span>Sort transactions</span>
        <select v-model="sortOrder" class="select">
          <option value="date-desc">Date: newest first</option>
          <option value="date-asc">Date: oldest first</option>
          <option value="amount-desc">Amount: largest first</option>
          <option value="amount-asc">Amount: smallest first</option>
        </select>
      </label>
      <button
        v-if="selectedCategoryId !== ''"
        class="button button-secondary button-small"
        type="button"
        @click="selectedCategoryId = ''"
      >Clear category</button>
    </section>

    <div class="stat-grid">
      <article class="stat">
        <div class="stat-label">Income</div>
        <div class="stat-value amount-positive">{{ formatCurrency(income) }}</div>
      </article>
      <article class="stat">
        <div class="stat-label">Expenses</div>
        <div class="stat-value amount-negative">{{ formatCurrency(expenses) }}</div>
      </article>
      <article class="stat">
        <div class="stat-label">Net cash flow</div>
        <div :class="['stat-value', amountClass(net)]">{{ formatCurrency(net) }}</div>
      </article>
      <article class="stat">
        <div class="stat-label">Transactions</div>
        <div class="stat-value">{{ transactionCount }}</div>
        <div v-if="filteredTransactions.length !== transactionCount" class="stat-detail">{{ filteredTransactions.length }} categorized allocations</div>
      </article>
    </div>

    <LoadingState v-if="loading" label="Building your monthly view…" />
    <StatePanel v-else-if="errorMessage" tone="error" title="This month could not be loaded" :message="errorMessage">
      <button class="button button-secondary button-small" type="button" @click="load">Try again</button>
    </StatePanel>
    <StatePanel v-else-if="!transactions.length" title="A quiet month" message="No transactions were recorded for this period." />
    <StatePanel
      v-else-if="!filteredTransactions.length"
      title="No matching transactions"
      message="No transactions in this month use the selected category."
    >
      <button class="button button-secondary button-small" type="button" @click="selectedCategoryId = ''">Show all categories</button>
    </StatePanel>

    <div v-else class="panel-grid monthly-grid">
      <section class="card span-6" aria-labelledby="expense-breakdown-heading">
        <div class="card-header">
          <div>
            <h2 id="expense-breakdown-heading">Expense breakdown</h2>
            <p>Select a category to filter the report</p>
          </div>
        </div>
        <div class="card-body category-list">
          <button
            v-for="category in expenseCategories"
            :key="category.name"
            class="category-row category-filter"
            type="button"
            :aria-pressed="isBreakdownCategorySelected(category.name)"
            :aria-label="`Filter the monthly report by ${category.name}`"
            @click="toggleBreakdownCategory(category.name)"
          >
            <div class="category-heading">
              <strong>{{ category.name }}</strong>
              <span>{{ formatCurrency(category.amount) }}</span>
            </div>
            <div class="bar-track" role="img" :aria-label="`${category.name}: ${category.percentage.toFixed(1)} percent of expenses`">
              <span :style="{ width: `${category.percentage}%` }" />
            </div>
            <small>{{ category.percentage.toFixed(1) }}% of expenses</small>
          </button>
          <StatePanel v-if="!expenseCategories.length" title="No expenses" message="No reportable expenses match this view." />
        </div>
      </section>

      <section class="card span-6" aria-labelledby="income-breakdown-heading">
        <div class="card-header">
          <div>
            <h2 id="income-breakdown-heading">Income breakdown</h2>
            <p>Select a category to filter the report</p>
          </div>
        </div>
        <div class="card-body category-list">
          <button
            v-for="category in incomeCategories"
            :key="category.name"
            class="category-row category-filter"
            type="button"
            :aria-pressed="isBreakdownCategorySelected(category.name)"
            :aria-label="`Filter the monthly report by ${category.name}`"
            @click="toggleBreakdownCategory(category.name)"
          >
            <div class="category-heading">
              <strong>{{ category.name }}</strong>
              <span>{{ formatCurrency(category.amount) }}</span>
            </div>
            <div class="bar-track bar-income" role="img" :aria-label="`${category.name}: ${category.percentage.toFixed(1)} percent of income`">
              <span :style="{ width: `${category.percentage}%` }" />
            </div>
            <small>{{ category.percentage.toFixed(1) }}% of income</small>
          </button>
          <StatePanel v-if="!incomeCategories.length" title="No income" message="No reportable income matches this view." />
        </div>
      </section>

      <section class="card span-12 transactions" aria-labelledby="month-transactions-heading">
        <div class="card-header">
          <div>
            <h2 id="month-transactions-heading">Transactions</h2>
            <p>{{ filteredTransactions.length }} {{ filteredTransactions.length === 1 ? 'allocation' : 'allocations' }}</p>
          </div>
        </div>
        <TransactionTable :transactions="sortedTransactions" :show-account="false" compact />
      </section>
    </div>
  </div>
</template>

<style scoped>
.compact-select { width: auto; min-width: 7rem; }
.report-controls { display: grid; grid-template-columns: minmax(12rem, 1fr) minmax(12rem, 1fr) auto; align-items: end; gap: .85rem; margin-bottom: 1.25rem; padding: 1rem 1.25rem; }
.report-controls .button { margin-bottom: .05rem; }
.stat-grid { margin-bottom: 1.25rem; }
.monthly-grid { margin-top: 1.25rem; }
.category-list { display: grid; gap: 1.3rem; }
.category-heading { display: flex; justify-content: space-between; gap: 1rem; font-size: .9rem; }
.category-filter { width: 100%; padding: .65rem; border: 1px solid transparent; border-radius: .7rem; background: transparent; color: inherit; text-align: left; cursor: pointer; transition: border-color .16s ease, background .16s ease, transform .16s ease; }
.category-filter:hover { border-color: var(--mint-200); background: var(--mint-50); transform: translateY(-1px); }
.category-filter:focus-visible { outline: 3px solid color-mix(in srgb, var(--mint-500) 35%, transparent); outline-offset: 2px; }
.category-filter[aria-pressed="true"] { border-color: var(--mint-400); background: var(--mint-50); }
.bar-track { height: .55rem; margin: .5rem 0 .25rem; overflow: hidden; border-radius: 999px; background: #e8f1ef; }
.bar-track span { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, var(--mint-700), var(--mint-300)); }
.bar-income span { background: linear-gradient(90deg, #166534, #86efac); }
.category-row small { color: var(--muted); }
.card-header p { margin: .2rem 0 0; color: var(--muted); font-size: .76rem; }
.transactions { overflow: hidden; }
@media (max-width: 720px) {
  .report-controls { grid-template-columns: 1fr; }
  .report-controls .button { width: 100%; }
}
</style>
