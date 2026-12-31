<script setup lang="ts">
import type { DashboardReport } from '#shared/dashboard'
import { toDateInputValue } from '#shared/utils'

definePageMeta({
  middleware: [(to) => {
    if (['description', 'accountId', 'categoryId', 'tagId', 'startDate', 'endDate'].some(key => typeof to.query[key] === 'string' && to.query[key])) {
      return navigateTo({ path: '/transactions', query: to.query }, { replace: true })
    }
  }]
})
useHead({ title: 'Overview' })
const { formatCurrency, amountClass } = useFormatters()
const report = ref<DashboardReport | null>(null)
const loading = ref(true)
const error = ref('')
const today = toDateInputValue(new Date())
const monthLabel = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(new Date(today + 'T12:00:00'))
const chartMax = computed(() => Math.max(1, ...(report.value?.history.flatMap(p => [p.income, p.expenses]) ?? [])))
const trendLink = computed(() => report.value ? { path: '/trends', query: { view: 'custom', startDate: report.value.history[0]?.startDate ?? report.value.startDate, endDate: report.value.asOf, granularity: 'month' } } : '/trends')
const monthTrendLink = computed(() => report.value ? { path: '/trends', query: { view: 'custom', startDate: report.value.startDate, endDate: report.value.asOf, granularity: 'day' } } : '/trends')
function shortMonth(date: string) { return new Intl.DateTimeFormat(undefined, { month: 'short', timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z')) }
function percent(value: number) { return new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value) + '%' }
function signedMoney(value: number) { return (value > 0 ? '+' : '') + formatCurrency(value) }
async function load() {
  loading.value = true; error.value = ''
  try { report.value = await $fetch<DashboardReport>('/api/dashboard', { query: { asOf: today } }) }
  catch (cause) { report.value = null; error.value = cause instanceof Error ? cause.message : 'Unable to load the overview.' }
  finally { loading.value = false }
}
onMounted(load)
</script>

<template>
  <div class="dashboard">
    <PageHeader eyebrow="Your financial workspace" title="Overview" :description="monthLabel + ' · See where your money stands.'">
      <template #actions>
        <NuxtLink class="button button-primary" to="/transactions">Transactions →</NuxtLink>
        <NuxtLink class="button button-secondary" to="/import">Import statement</NuxtLink>
      </template>
    </PageHeader>
    <LoadingState v-if="loading" label="Loading your finances…" />
    <StatePanel v-else-if="error" tone="error" title="Overview unavailable" :message="error"><button class="button button-secondary" type="button" @click="load">Retry</button></StatePanel>
    <template v-else-if="report">
      <section class="hero-grid" aria-label="Financial position">
        <article class="wealth-hero">
          <div class="hero-top"><span class="hero-label">MANUAL NET WORTH</span><NuxtLink to="/wealth">Manage wealth →</NuxtLink></div>
          <template v-if="report.wealth.valuedCount">
            <div class="hero-number">{{ formatCurrency(report.wealth.netWorthCents / 100) }}</div>
            <div class="hero-values"><div><span>Assets</span><strong>{{ formatCurrency(report.wealth.assetsCents / 100) }}</strong></div><div><span>Liabilities</span><strong>{{ formatCurrency(report.wealth.liabilitiesCents / 100) }}</strong></div></div>
            <div v-if="report.wealth.assetsCents + report.wealth.liabilitiesCents > 0" class="wealth-bar" aria-hidden="true"><div :style="{ width: (report.wealth.assetsCents / (report.wealth.assetsCents + report.wealth.liabilitiesCents) * 100) + '%' }" /></div>
            <p v-if="report.wealth.unvaluedCount">{{ report.wealth.unvaluedCount }} positions not yet valued.</p>
          </template>
          <template v-else><div class="hero-number">Not tracked</div><p>Record asset values and outstanding debts to track your wealth.</p><NuxtLink class="hero-cta" to="/wealth">Add your first position</NuxtLink></template>
          <p class="hero-foot">Manual valuations only. Ledger balances are separate to avoid double-counting.</p>
        </article>
        <article class="card ledger-card">
          <div class="hero-top"><span class="hero-label">LEDGER BALANCE</span><NuxtLink to="/balances">View accounts →</NuxtLink></div>
          <div class="ledger-number">{{ report.ledger.accountCount ? formatCurrency(report.ledger.balance) : 'No accounts' }}</div>
          <p>Across {{ report.ledger.accountCount }} recorded accounts.</p>
          <p class="muted">Based on all imported ledger activity, not reconciled or live bank balances.</p>
        </article>
      </section>
      <section class="month-section" aria-labelledby="month-heading">
        <div class="section-heading"><div><h2 id="month-heading">This month</h2><p>{{ report.startDate }} – {{ report.asOf }} · Excludes designated cash-flow categories</p></div><NuxtLink :to="monthTrendLink">Explore cash flow →</NuxtLink></div>
        <div class="stat-grid dashboard-stats">
          <article class="stat"><div class="stat-label">Income</div><div class="stat-value amount-positive">{{ formatCurrency(report.current.income) }}</div></article>
          <article class="stat"><div class="stat-label">Outflows</div><div class="stat-value">{{ formatCurrency(report.current.expenses) }}</div></article>
          <article class="stat"><div class="stat-label">Net cash flow</div><div :class="['stat-value', amountClass(report.current.net)]">{{ formatCurrency(report.current.net) }}</div></article>
          <article class="stat"><div class="stat-label">Cash-flow savings rate</div><div class="stat-value">{{ report.savingsRate === null ? '—' : percent(report.savingsRate) }}</div><div class="stat-detail">Net cash flow ÷ income</div></article>
        </div>
      </section>
      <div class="dashboard-grid">
        <section class="card chart-card" aria-labelledby="history-heading">
          <div class="card-header"><div><h2 id="history-heading">Cash flow history</h2><p class="muted">Last six calendar months · current month to date</p></div><NuxtLink :to="trendLink">Trends →</NuxtLink></div>
          <div class="card-body">
            <div class="legend"><span><i class="income-dot" /> Income</span><span><i class="expense-dot" /> Outflows</span></div>
            <div class="chart" aria-hidden="true">
              <div v-for="point in report.history" :key="point.startDate" class="chart-month">
                <div class="chart-bars"><div class="income-bar" :style="{ height: (point.income / chartMax * 100) + '%' }" /><div class="expense-bar" :style="{ height: (point.expenses / chartMax * 100) + '%' }" /></div>
                <span>{{ shortMonth(point.startDate) }}</span>
              </div>
            </div>
            <details class="chart-details"><summary>View exact monthly values</summary><div class="table-wrap"><table><thead><tr><th>Month</th><th>Income</th><th>Outflows</th><th>Net</th></tr></thead><tbody><tr v-for="point in report.history" :key="point.startDate"><td>{{ point.startDate.slice(0, 7) }}</td><td>{{ formatCurrency(point.income) }}</td><td>{{ formatCurrency(point.expenses) }}</td><td>{{ formatCurrency(point.net) }}</td></tr></tbody></table></div></details>
          </div>
        </section>
        <section class="card category-card" aria-labelledby="category-heading">
          <div class="card-header"><h2 id="category-heading">Top spending categories</h2><NuxtLink :to="monthTrendLink">Details →</NuxtLink></div>
          <div class="card-body category-list">
            <p v-if="!report.categories.length" class="muted">No recorded outflows this month.</p>
            <NuxtLink v-for="category in report.categories" :key="category.id" class="category-row" :to="{ path: '/trends', query: { view: 'custom', startDate: report.startDate, endDate: report.asOf, granularity: 'day', categoryIds: String(category.id) } }">
              <div><strong>{{ category.name }}</strong><span>{{ formatCurrency(category.current) }}</span></div>
              <div class="category-track"><div :style="{ width: (report.current.expenses ? category.current / report.current.expenses * 100 : 0) + '%' }" /></div>
            </NuxtLink>
          </div>
        </section>
        <section class="card attention-card" aria-labelledby="attention-heading">
          <div class="card-header"><h2 id="attention-heading">Needs attention</h2></div>
          <div class="card-body">
            <NuxtLink class="attention-item" to="/categorize"><div><strong>{{ report.review.uncategorized }} uncategorized allocations</strong><p>{{ report.review.aiAssigned }} have an AI suggestion ready.</p></div><span aria-hidden="true">→</span></NuxtLink>
            <NuxtLink class="attention-item" to="/wealth"><div><strong>{{ report.wealth.unvaluedCount }} positions without a valuation</strong><p>Review your manual wealth records.</p></div><span aria-hidden="true">→</span></NuxtLink>
            <NuxtLink class="attention-item" :to="monthTrendLink"><div><strong>Outflow change: {{ signedMoney(report.current.expenses - report.previous.expenses) }}</strong><p>Compared with {{ report.previousRange.startDate }} – {{ report.previousRange.endDate }} (equal-length period).</p></div><span aria-hidden="true">→</span></NuxtLink>
          </div>
        </section>
        <section class="card assistant-card" aria-labelledby="assistant-heading">
          <div class="card-body"><span class="assistant-mark" aria-hidden="true">✦</span><h2 id="assistant-heading">Make sense of your money</h2><p>Ask Spearmint to explain your spending, compare periods, or find a transaction.</p><NuxtLink class="button button-primary" to="/assistant">Ask Spearmint →</NuxtLink></div>
        </section>
        <section class="card recent-card" aria-labelledby="recent-heading">
          <div class="card-header"><div><h2 id="recent-heading">Recent activity</h2><p class="muted">Latest recorded allocations, including transfers.</p></div><NuxtLink to="/transactions">All transactions →</NuxtLink></div>
          <div v-if="!report.recent.length" class="card-body"><p>No transactions recorded yet.</p><NuxtLink class="button button-secondary" to="/import">Import transactions</NuxtLink></div>
          <TransactionTable v-else :transactions="report.recent" compact />
        </section>
      </div>
    </template>
  </div>
</template>

<style scoped>
.dashboard h2 { margin: 0; font-size: 1.1rem; }
.dashboard p { margin: .35rem 0; }
.dashboard a:not(.button):not(.category-row):not(.attention-item) { font-weight: 700; text-decoration-color: currentColor; text-underline-offset: .2em; }
.hero-grid { display: grid; grid-template-columns: 1.6fr 1fr; gap: 1rem; margin-bottom: 2rem; }
.wealth-hero, .ledger-card { padding: clamp(1rem, 3vw, 1.8rem); border-radius: var(--radius-lg); min-width: 0; }
.wealth-hero { background: linear-gradient(135deg, var(--mint-950), var(--mint-700)); color: white; box-shadow: var(--shadow-lg); }
.hero-top { display: flex; align-items: center; flex-wrap: wrap; justify-content: space-between; gap: .5rem; }
.hero-top a { font-size: .82rem; }
.hero-label { font-size: .72rem; font-weight: 800; letter-spacing: .1em; }
.hero-number, .ledger-number { font-size: clamp(1.8rem, 5vw, 3rem); font-weight: 800; letter-spacing: -.05em; margin: .45rem 0; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.hero-values { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; margin: .8rem 0; }
.hero-values div { display: grid; }
.hero-values span, .hero-foot { color: #d0f1eb; font-size: .8rem; }
.hero-values strong { font-size: 1.2rem; overflow-wrap: anywhere; }
.wealth-bar { height: .6rem; border-radius: 1rem; background: #e9a4a4; overflow: hidden; margin: 1rem 0; }
.wealth-bar div { height: 100%; background: var(--mint-300); }
.hero-cta { display: inline-block; margin: .5rem 0; }
.ledger-card { display: flex; flex-direction: column; justify-content: center; }
.muted { color: var(--muted); font-size: .8rem; }
.month-section { margin-bottom: 1.5rem; }
.section-heading { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .6rem; margin-bottom: .8rem; }
.section-heading p { color: var(--muted); font-size: .8rem; }
.dashboard-stats .stat { min-width: 0; overflow-wrap: anywhere; }
.dashboard-grid { display: grid; grid-template-columns: 1.4fr 1fr; gap: 1rem; align-items: start; }
.dashboard-grid > section { min-width: 0; overflow: hidden; }
.legend { display: flex; flex-wrap: wrap; gap: 1rem; color: var(--muted); font-size: .8rem; }
.legend span { display: flex; align-items: center; gap: .35rem; }
.legend i { width: .75rem; height: .75rem; border-radius: .2rem; }
.income-dot, .income-bar { background: var(--mint-600); }
.expense-dot, .expense-bar { background: #c2414b; }
.chart { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: .5rem; padding-top: 1rem; }
.chart-month { display: grid; text-align: center; color: var(--muted); font-size: .8rem; gap: .4rem; }
.chart-bars { display: flex; justify-content: center; align-items: end; height: 10rem; gap: .3rem; border-bottom: 1px solid var(--line); background: repeating-linear-gradient(to top, transparent 0, transparent calc(25% - 1px), var(--line) calc(25% - 1px), var(--line) 25%); }
.chart-bars div { width: 30%; max-width: 2.2rem; border-radius: .25rem .25rem 0 0; }
.chart-details { margin-top: 1rem; font-size: .8rem; color: var(--muted); }
.chart-details summary { cursor: pointer; }
.category-list { display: grid; gap: 1rem; }
.category-row { display: grid; gap: .45rem; text-decoration: none; }
.category-row > div:first-child { display: flex; align-items: baseline; justify-content: space-between; gap: .5rem; font-size: .9rem; }
.category-row:hover strong { text-decoration: underline; }
.category-track { height: .55rem; border-radius: 1rem; background: var(--mint-100); overflow: hidden; }
.category-track div { height: 100%; background: var(--mint-700); }
.attention-item { display: flex; align-items: center; justify-content: space-between; text-decoration: none; gap: .5rem; padding: .8rem 0; border-bottom: 1px solid var(--line); }
.attention-item:last-child { border-bottom: 0; }
.attention-item:hover strong { text-decoration: underline; }
.attention-item p { color: var(--muted); font-size: .8rem; }
.assistant-card { background: var(--mint-50); }
.assistant-mark { font-size: 1.8rem; color: var(--mint-700); }
.assistant-card .button { margin-top: 1rem; }
.recent-card { grid-column: 1 / -1; }
@media (max-width: 820px) { .hero-grid, .dashboard-grid { grid-template-columns: 1fr; } }
@media (max-width: 560px) { .dashboard-stats { grid-template-columns: 1fr 1fr; } .dashboard-stats .stat { padding: .8rem; } .chart-bars { height: 7rem; } .hero-values { grid-template-columns: 1fr; } }
</style>
