<script setup lang="ts">
import type { Account, Category, Transaction } from '#shared/types'
import type { ChartView, TrendFilters, TrendReport, TrendPoint } from '#shared/trends'
import { alignComparisonPoints, calendarComparisonRange, chartViewRange, periodChange } from '#shared/trends'
import { toDateInputValue } from '#shared/utils'

useHead({ title: 'Spending trends' })
const route = useRoute()
const router = useRouter()
const api = useSpearmintApi()
const { formatCurrency } = useFormatters()
const today = toDateInputValue(new Date())
const chartView = ref<ChartView>('year')
const selectedMonth = ref(today.slice(0, 7))
const filters = reactive<TrendFilters>({ ...chartViewRange('year', today), accountIds: [], categoryIds: [], includeExcluded: false })
const report = ref<TrendReport | null>(null)
const comparisonReport = ref<TrendReport | null>(null)
const showComparison = ref(true)
const comparisonError = ref('')
const comparisonTitle = computed(() => appliedView.value === 'year' ? 'Same months last year' : 'Previous month')
const comparisonPoints = computed(() => appliedView.value === 'custom' ? [] : alignComparisonPoints(appliedView.value, report.value?.points ?? [], comparisonReport.value?.points ?? []))
const visibleComparison = computed(() => showComparison.value && appliedView.value !== 'custom' && comparisonReport.value !== null)
const hoveredComparison = computed(() => {
  if (!visibleComparison.value || !hoveredPoint.value) return null
  const index = report.value?.points.findIndex(point => point.startDate === hoveredPoint.value?.startDate) ?? -1
  return comparisonPoints.value[index] ?? null
})
const accounts = ref<Account[]>([])
const categories = ref<Category[]>([])
const loading = ref(false)
const errorMessage = ref('')
const supporting = ref<Transaction[]>([])
const supportingTitle = ref('')
const detailLoading = ref(false)
const detailError = ref('')
const supportingSection = ref<HTMLElement | null>(null)
const appliedFilters = ref<TrendFilters>({ ...filters, accountIds: [], categoryIds: [] })
const hoveredPoint = ref<TrendPoint | null>(null)
const hoveredChart = ref<'spending' | 'cash-flow' | null>(null)
const appliedView = ref<ChartView>('year')
const monthFormatter = new Intl.DateTimeFormat('en-US', { month: 'short', timeZone: 'UTC' })
function axisLabel(point: TrendPoint) {
  return appliedFilters.value.granularity === 'day' ? String(Number(point.startDate.slice(8, 10))) : appliedFilters.value.granularity === 'month' ? monthFormatter.format(new Date(`${point.startDate}T00:00:00Z`)) : point.startDate.slice(5)
}
function pointLabel(point: TrendPoint) {
  return `${point.startDate}${point.endDate !== point.startDate ? ` through ${point.endDate}` : ''}${point.startDate.slice(0, 7) === today.slice(0, 7) && appliedFilters.value.granularity === 'month' ? ' (current month, incomplete)' : ''}`
}
function hoverPoint(point: TrendPoint, chart: 'spending' | 'cash-flow') {
  hoveredPoint.value = point
  hoveredChart.value = chart
}
function clearHover() { hoveredPoint.value = null; hoveredChart.value = null }
async function activatePoint(point: TrendPoint, categoryId?: number, key = 'net') {
  if (appliedView.value === 'year') {
    selectedMonth.value = point.startDate.slice(0, 7)
    chartView.value = 'month'
    await changeView()
  } else await drill(point, categoryId, key)
}
async function moveMonth(offset: number) {
  if (!selectedMonth.value) return
  const date = new Date(`${selectedMonth.value}-01T00:00:00Z`)
  date.setUTCMonth(date.getUTCMonth() + offset)
  selectedMonth.value = date.toISOString().slice(0, 7)
  await changeView()
}
async function goToday() {
  selectedMonth.value = today.slice(0, 7)
  await changeView()
}
const includesCurrentMonth = computed(() => appliedFilters.value.startDate <= today && appliedFilters.value.endDate >= `${today.slice(0, 7)}-01`)
let requestId = 0
let detailId = 0
function readUrl() {
  const query = route.query
  chartView.value = query.view === 'year' || query.view === 'month' ? query.view : query.startDate || query.endDate || query.granularity ? 'custom' : 'year'
  selectedMonth.value = typeof query.month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(query.month) ? query.month : today.slice(0, 7)
  filters.startDate = typeof query.startDate === 'string' ? query.startDate : chartViewRange('year', today).startDate
  filters.endDate = typeof query.endDate === 'string' ? query.endDate : today
  filters.granularity = query.granularity === 'day' || query.granularity === 'week' ? query.granularity : 'month'
  filters.accountIds = String(query.accountIds ?? '').split(',').filter(Boolean).map(Number)
  filters.categoryIds = String(query.categoryIds ?? '').split(',').filter(Boolean).map(Number)
  filters.includeExcluded = query.includeExcluded === 'true'
  setViewRange()
}
function setViewRange() {
  if (chartView.value === 'year') Object.assign(filters, chartViewRange('year', today))
  if (chartView.value === 'month' && selectedMonth.value) Object.assign(filters, chartViewRange('month', `${selectedMonth.value}-01`))
}
async function changeView() {
  setViewRange()
  await apply()
}
function queryFor(value: TrendFilters) {
  return { ...value, accountIds: value.accountIds.join(','), categoryIds: value.categoryIds.join(','), includeExcluded: String(value.includeExcluded) }
}
async function load() {
  const id = ++requestId
  ++detailId
  supportingTitle.value = ''
  supporting.value = []
  detailError.value = ''
  detailLoading.value = false
  loading.value = true
  errorMessage.value = ''
  report.value = null
  comparisonReport.value = null
  comparisonError.value = ''
  clearHover()
  try {
    const snapshot = { ...filters, accountIds: [...filters.accountIds], categoryIds: [...filters.categoryIds] }
    const view = chartView.value
    const comparisonFilters = view === 'custom' ? null : { ...snapshot, ...calendarComparisonRange(view, snapshot.startDate, snapshot.endDate) }
    const [current, prior] = await Promise.allSettled([
      $fetch<TrendReport>('/api/analytics', { query: queryFor(snapshot) }),
      comparisonFilters ? $fetch<TrendReport>('/api/analytics', { query: queryFor(comparisonFilters) }) : Promise.resolve(null)
    ])
    if (id !== requestId) return
    if (current.status === 'rejected') throw current.reason
    report.value = current.value
    appliedFilters.value = snapshot
    appliedView.value = view
    if (prior.status === 'fulfilled') comparisonReport.value = prior.value
    else comparisonError.value = 'Comparison could not be loaded. Update the report to try again.'
  } catch (error) {
    if (id === requestId) errorMessage.value = error instanceof Error ? error.message : 'Unable to load trends.'
  } finally { if (id === requestId) loading.value = false }
}
async function apply() {
  setViewRange()
  const query = { ...queryFor(filters), view: chartView.value, ...(chartView.value === 'month' ? { month: selectedMonth.value } : {}) }
  if (Object.entries(query).every(([key, value]) => String(route.query[key] ?? '') === String(value))) { await load(); return }
  await router.replace({ query })
}
const series = computed(() => [
  { key: 'expenses', name: 'Total spend', color: '#be123c', categoryId: undefined },
  ...(report.value?.categories ?? []).map((category, index) => ({ key: String(category.id), name: category.name, color: ['#9333ea', '#c2410c', '#0e7490', '#4d7c0f', '#a16207'][index % 5]!, categoryId: category.id }))
])
function valueAt(point: TrendPoint, key: string) {
  if (key === 'income' || key === 'expenses' || key === 'net') return point[key]
  return point.categories[key] ?? 0
}
const bounds = computed(() => {
  const values = (report.value?.points ?? []).flatMap(point => series.value.map(item => valueAt(point, item.key)))
  if (visibleComparison.value) values.push(...comparisonPoints.value.flatMap(point => point ? [point.expenses] : []))
  return { min: Math.min(0, ...values), max: Math.max(1, ...values) }
})
function x(index: number) { return 50 + index * 900 / Math.max(1, (report.value?.points.length ?? 1) - 1) }
function y(value: number) { return 250 - (value - bounds.value.min) / (bounds.value.max - bounds.value.min) * 220 }
function path(key: string) { return (report.value?.points ?? []).map((point, index) => `${x(index)},${y(valueAt(point, key))}`).join(' ') }
function comparisonPath(key: 'income' | 'expenses', bars = false) {
  let segment = false
  return comparisonPoints.value.map((point, index) => {
    if (!point) { segment = false; return '' }
    const command = segment ? 'L' : 'M'
    segment = true
    const position = bars ? barX(index) + barWidth() + 1 : x(index)
    return `${command}${position},${bars ? 250 - barHeight(point[key]) : y(point[key])}`
  }).join(' ')
}
async function drill(point?: TrendPoint, categoryId?: number, key = 'net', previous = false) {
  const id = ++detailId
  const range = previous ? report.value!.previousRange : appliedFilters.value
  supportingTitle.value = `${categories.value.find(category => category.id === categoryId)?.name ?? (key === 'expenses' ? 'Spending' : key === 'income' ? 'Income' : 'Cash flow')}: ${point?.startDate ?? range.startDate} through ${point?.endDate ?? range.endDate}`
  detailLoading.value = true
  detailError.value = ''
  supporting.value = []
  await nextTick()
  supportingSection.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  try {
    const rows = await $fetch<Transaction[]>('/api/analytics/transactions', { query: { ...queryFor({ ...appliedFilters.value,
      startDate: point?.startDate ?? range.startDate, endDate: point?.endDate ?? range.endDate,
      categoryIds: categoryId === undefined ? appliedFilters.value.categoryIds : [categoryId] }), direction: categoryId !== undefined || key === 'expenses' ? 'expense' : key === 'income' ? 'income' : undefined } })
    if (id === detailId) supporting.value = rows
  } catch (error) { if (id === detailId) detailError.value = error instanceof Error ? error.message : 'Unable to load transactions.' }
  finally { if (id === detailId) detailLoading.value = false }
}
const categoryMax = computed(() => Math.max(1, ...(report.value?.categories ?? []).flatMap(category => [category.current, category.previous])))
const barMax = computed(() => Math.max(1, ...(report.value?.points ?? []).flatMap(point => [point.income, point.expenses]), ...(visibleComparison.value ? comparisonPoints.value.flatMap(point => point ? [point.income, point.expenses] : []) : [])))
function barX(index: number) { return 50 + (index + .5) * 900 / Math.max(1, report.value?.points.length ?? 1) - barWidth() - 1 }
function barWidth() { return Math.min(35, 380 / Math.max(1, report.value?.points.length ?? 1)) }
function barHeight(amount: number) { return amount / barMax.value * 220 }
function categoryChange(current: number, previous: number) {
  const change = periodChange(current, previous)
  return `${formatCurrency(change.absolute)} · ${change.percentage === null ? 'prior period is zero' : `${change.percentage.toFixed(1)}%`}`
}
function comparison(key: 'income' | 'expenses' | 'net') {
  if (!report.value) return ''
  const change = periodChange(report.value.current[key], report.value.previous[key])
  return `${formatCurrency(change.absolute)} (${change.percentage === null ? 'no percentage: prior period is zero' : `${change.percentage.toFixed(1)}%`})`
}
watch(() => route.query, () => { readUrl(); load() })
onMounted(async () => {
  readUrl()
  await Promise.all([load(), Promise.all([api.accounts.all(), api.categories.all()]).then(([a, c]) => { accounts.value = a; categories.value = c }).catch(() => { errorMessage.value = 'Unable to load report controls.' })])
})
</script>

<template>
  <div>
    <PageHeader eyebrow="Trends & category explorer" title="See what changed over time." description="Compare cash flow with the preceding period of the same length. Spending includes negative allocations; positive refunds appear in income." />
    <form class="card controls" @submit.prevent="apply">
      <div class="view-controls">
        <div class="view-switch" role="group" aria-label="Chart view">
          <button v-for="view in (['year', 'month', 'custom'] as const)" :key="view" type="button" :class="['button', chartView === view ? 'button-primary' : 'button-secondary']" :aria-pressed="chartView === view" @click="chartView = view; changeView()">{{ view === 'year' ? 'Year · Last 12 months' : view === 'month' ? 'Month · Daily' : 'Custom' }}</button>
        </div>
        <p>{{ chartView === 'year' ? 'Monthly values for the last 12 months, including the current month through today.' : chartView === 'month' ? 'Daily values for every day in the selected month.' : 'Choose a date range and interval.' }}</p>
      </div>
      <div v-if="chartView === 'month'" class="month-navigation">
        <button type="button" class="button button-secondary" aria-label="Previous month" @click="moveMonth(-1)">←</button>
        <label class="field"><span>Month</span><input v-model="selectedMonth" class="input" type="month" required @change="changeView"></label>
        <button type="button" class="button button-secondary" aria-label="Next month" @click="moveMonth(1)">→</button>
        <button type="button" class="button button-secondary" @click="goToday">Today</button>
      </div>
      <template v-if="chartView === 'custom'">
        <label class="field"><span>Start date</span><input v-model="filters.startDate" class="input" type="date" required></label>
        <label class="field"><span>End date</span><input v-model="filters.endDate" class="input" type="date" :min="filters.startDate" required></label>
        <label class="field"><span>Interval</span><select v-model="filters.granularity" class="select"><option value="day">Day</option><option value="week">Week (Monday)</option><option value="month">Month</option></select></label>
      </template>
      <label class="field"><span>Accounts (none selected = all)</span><select v-model="filters.accountIds" class="select" multiple><option v-for="account in accounts" :key="account.id" :value="account.id">{{ account.name }}</option></select></label>
      <label class="field"><span>Categories (none selected = all)</span><select v-model="filters.categoryIds" class="select" multiple><option v-for="category in categories" :key="category.id" :value="category.id">{{ category.name }}</option></select></label>
      <label><input v-model="filters.includeExcluded" type="checkbox"> Include cash-flow exclusions</label>
      <button class="button button-primary" type="submit">Update report</button>
    </form>
    <LoadingState v-if="loading" label="Calculating trends…" />
    <StatePanel v-else-if="errorMessage" tone="error" title="Report could not be loaded" :message="errorMessage" />
    <template v-if="report && !loading">
      <p>Selected period: {{ appliedFilters.startDate }} through {{ appliedFilters.endDate }}. Previous period: {{ report.previousRange.startDate }} through {{ report.previousRange.endDate }}. {{ report.current.transactionCount }} parent transactions.</p>
      <p v-if="includesCurrentMonth" class="partial-month">Current month is incomplete. Values recorded so far may be lower than a full month.</p>
      <div v-if="appliedView !== 'custom'" class="comparison-controls">
        <label><input v-model="showComparison" type="checkbox"> Show comparison: {{ comparisonTitle }}</label>
        <p v-if="comparisonError" role="status">{{ comparisonError }}</p>
        <p v-else-if="visibleComparison">Dashed lines show {{ comparisonTitle.toLowerCase() }}. {{ appliedView === 'month' ? 'Days align by day number; days absent from the previous month have no comparison.' : 'Months align with the same month a year earlier; the current month compares through the same date last year.' }} Summary changes and category bars below still compare the preceding period of equal length.</p>
      </div>
      <div class="stat-grid">
        <article v-for="key in (['income', 'expenses', 'net'] as const)" :key="key" class="stat"><div class="stat-label">{{ key === 'expenses' ? 'Spending' : key }}</div><div class="stat-value">{{ formatCurrency(report.current[key]) }}</div><div class="stat-detail">Change: {{ comparison(key) }}</div></article>
      </div>
      <section class="card chart" aria-labelledby="trend-heading">
        <h2 id="trend-heading">Spending over time</h2>
        <p>{{ appliedView === 'year' ? 'Click a month to open its daily view.' : 'Click a point for its supporting transactions.' }} Hover or focus a point for details. Legend items open transactions for the full period.</p>
        <div class="legend"><button v-for="item in series" :key="item.key" class="button button-secondary button-small" :style="{ borderColor: item.color }" @click="drill(undefined, item.categoryId, item.key)">{{ item.name }}</button></div>
        <p v-if="visibleComparison" class="comparison-legend"><span class="comparison-swatch" /> Dashed gray: total spending, {{ comparisonTitle.toLowerCase() }}.</p>
        <div class="chart-scroll"><svg viewBox="0 0 1000 300" role="group" aria-labelledby="trend-heading" aria-describedby="chart-description" @mouseleave="clearHover">
          <desc id="chart-description">Total spending and category spending over time. Values and transaction links are in the following table.</desc>
          <ChartIntervalAxis :points="report.points" :label="axisLabel" :description="pointLabel" :opens-month="appliedView === 'year'" @activate="activatePoint($event, undefined, 'expenses')" @hover="hoverPoint($event, 'spending')" @leave="clearHover" />
          <line x1="50" :y1="y(0)" x2="950" :y2="y(0)" stroke="#cbd5e1" />
          <text x="0" y="25" font-size="12">{{ formatCurrency(bounds.max) }}</text><text x="0" y="275" font-size="12">{{ formatCurrency(bounds.min) }}</text>
          <g v-for="item in series" :key="item.key">
            <polyline :points="path(item.key)" fill="none" :stroke="item.color" stroke-width="2" />
            <circle v-for="(point, index) in report.points" :key="point.startDate" :cx="x(index)" :cy="y(valueAt(point, item.key))" r="4" :fill="item.color" class="chart-point" @mouseenter="hoverPoint(point, 'spending')" @click="activatePoint(point, item.categoryId, item.key)"><title>{{ item.name }}: {{ point.startDate }}: {{ formatCurrency(valueAt(point, item.key)) }}</title></circle>
          </g>
          <g v-if="visibleComparison">
            <path :d="comparisonPath('expenses')" fill="none" stroke="#475569" stroke-width="2" stroke-dasharray="7 5" pointer-events="none" />
            <template v-for="(point, index) in comparisonPoints" :key="index">
              <circle v-if="point" :cx="x(index)" :cy="y(point.expenses)" r="4" fill="white" stroke="#475569" pointer-events="none" />
            </template>
          </g>
          </svg></div>
        <ChartHoverDetails :point="hoveredChart === 'spending' ? hoveredPoint : null" :label="hoveredPoint ? pointLabel(hoveredPoint) : ''" :comparison="hoveredComparison" :comparison-title="comparisonTitle" :show-comparison="visibleComparison" />
        <details class="chart-data"><summary>View chart values and transaction links</summary><div class="table-wrap"><table><caption class="sr-only">Chart values and supporting transaction links</caption><thead><tr><th scope="col">Period</th><th v-for="item in series" :key="item.key" scope="col">{{ item.name }}</th><th scope="col">Transactions</th></tr></thead><tbody><tr v-for="point in report.points" :key="point.startDate"><th scope="row">{{ point.startDate }} – {{ point.endDate }}</th><td v-for="item in series" :key="item.key"><button class="value-link" @click="drill(point, item.categoryId, item.key)">{{ formatCurrency(valueAt(point, item.key)) }}</button></td><td>{{ point.transactionCount }}</td></tr></tbody></table></div></details>
      </section>
      <section class="card chart" aria-labelledby="cash-flow-bars-heading">
        <h2 id="cash-flow-bars-heading">Income versus spending</h2><p>Green bars show income; rose bars show spending. Compare each interval using the values and links below.</p>
        <p v-if="visibleComparison" class="comparison-legend">Dashed green: comparison income. Dashed rose: comparison spending.</p>
        <div class="chart-scroll"><svg viewBox="0 0 1000 300" role="group" aria-labelledby="cash-flow-bars-heading" aria-describedby="bar-description" @mouseleave="clearHover">
          <desc id="bar-description">Income and spending in each report interval. Exact values follow in the table.</desc>
          <ChartIntervalAxis :points="report.points" bars :label="axisLabel" :description="pointLabel" :opens-month="appliedView === 'year'" @activate="activatePoint($event)" @hover="hoverPoint($event, 'cash-flow')" @leave="clearHover" />
          <line x1="50" y1="250" x2="950" y2="250" stroke="#cbd5e1" /><text x="0" y="25" font-size="12">{{ formatCurrency(barMax) }}</text><text x="0" y="250" font-size="12">$0</text>
          <g v-for="(point, index) in report.points" :key="point.startDate"><rect :x="barX(index)" :y="250 - barHeight(point.income)" :width="barWidth()" :height="barHeight(point.income)" fill="#047857" class="chart-point" @mouseenter="hoverPoint(point, 'cash-flow')" @click="activatePoint(point, undefined, 'income')"><title>{{ point.startDate }} income: {{ formatCurrency(point.income) }}</title></rect><rect :x="barX(index) + barWidth() + 2" :y="250 - barHeight(point.expenses)" :width="barWidth()" :height="barHeight(point.expenses)" fill="#be123c" class="chart-point" @mouseenter="hoverPoint(point, 'cash-flow')" @click="activatePoint(point, undefined, 'expenses')"><title>{{ point.startDate }} spending: {{ formatCurrency(point.expenses) }}</title></rect></g>
          <g v-if="visibleComparison" pointer-events="none">
            <path :d="comparisonPath('income', true)" fill="none" stroke="#047857" stroke-width="2" stroke-dasharray="7 5" />
            <path :d="comparisonPath('expenses', true)" fill="none" stroke="#be123c" stroke-width="2" stroke-dasharray="7 5" />
            <template v-for="(point, index) in comparisonPoints" :key="index">
              <g v-if="point"><circle :cx="barX(index) + barWidth() + 1" :cy="250 - barHeight(point.income)" r="4" fill="white" stroke="#047857" /><circle :cx="barX(index) + barWidth() + 1" :cy="250 - barHeight(point.expenses)" r="4" fill="white" stroke="#be123c" /></g>
            </template>
          </g>
          </svg></div>
        <ChartHoverDetails :point="hoveredChart === 'cash-flow' ? hoveredPoint : null" :label="hoveredPoint ? pointLabel(hoveredPoint) : ''" :comparison="hoveredComparison" :comparison-title="comparisonTitle" :show-comparison="visibleComparison" />
        <details class="chart-data"><summary>View chart values and transaction links</summary><div class="table-wrap"><table><caption class="sr-only">Income versus spending chart values</caption><thead><tr><th scope="col">Interval</th><th scope="col">Income</th><th scope="col">Spending</th><th scope="col">Net cash flow</th></tr></thead><tbody><tr v-for="point in report.points" :key="point.startDate"><th scope="row">{{ point.startDate }} – {{ point.endDate }}</th><td><button class="value-link" @click="drill(point, undefined, 'income')">{{ formatCurrency(point.income) }}</button></td><td><button class="value-link" @click="drill(point, undefined, 'expenses')">{{ formatCurrency(point.expenses) }}</button></td><td><button class="value-link" @click="drill(point)">{{ formatCurrency(point.net) }}</button></td></tr></tbody></table></div></details>
      </section>
      <section v-if="visibleComparison" class="card chart" aria-labelledby="overlay-values-heading">
        <h2 id="overlay-values-heading">{{ comparisonTitle }}: comparison values</h2>
        <p>Open a comparison value to see its supporting transactions. A dash means no matching day exists.</p>
        <details class="chart-data"><summary>View comparison values and transaction links</summary><div class="table-wrap"><table><caption class="sr-only">Aligned comparison chart values</caption><thead><tr><th scope="col">Selected interval</th><th scope="col">Comparison interval</th><th scope="col">Income</th><th scope="col">Spending</th><th scope="col">Net</th></tr></thead><tbody><tr v-for="(point, index) in report.points" :key="point.startDate"><th scope="row">{{ pointLabel(point) }}</th><template v-if="comparisonPoints[index]"><td>{{ comparisonPoints[index]!.startDate }} through {{ comparisonPoints[index]!.endDate }}</td><td v-for="key in (['income', 'expenses', 'net'] as const)" :key="key"><button class="value-link" @click="drill(comparisonPoints[index]!, undefined, key)">{{ formatCurrency(comparisonPoints[index]![key]) }}</button></td></template><td v-else colspan="4">— No matching day</td></tr></tbody></table></div></details>
      </section>
      <section class="card chart" aria-labelledby="category-comparison-heading">
        <h2 id="category-comparison-heading">Category changes</h2><p>Solid green: selected period. Pale green: preceding period. Both bars use the same scale.</p>
        <StatePanel v-if="!report.categories.length" title="No spending in either period" message="Try another date range or category selection." />
        <div v-else class="category-comparisons"><article v-for="category in report.categories" :key="category.id"><h3>{{ category.name }}</h3><button class="category-bar" :aria-label="`${category.name}, selected period: ${formatCurrency(category.current)}. Open supporting transactions.`" @click="drill(undefined, category.id, 'expenses')"><span class="current-bar" :style="{ width: `${category.current / categoryMax * 100}%` }" /><strong>{{ formatCurrency(category.current) }}</strong></button><button class="category-bar" :aria-label="`${category.name}, previous period: ${formatCurrency(category.previous)}. Open supporting transactions.`" @click="drill(undefined, category.id, 'expenses', true)"><span class="previous-bar" :style="{ width: `${category.previous / categoryMax * 100}%` }" /><strong>{{ formatCurrency(category.previous) }}</strong></button><p>Change: {{ categoryChange(category.current, category.previous) }}</p></article></div>
        <details class="chart-data"><summary>View chart values and transaction links</summary><div v-if="report.categories.length" class="table-wrap"><table><caption class="sr-only">Category comparison chart values</caption><thead><tr><th scope="col">Category</th><th scope="col">Selected period</th><th scope="col">Previous period</th><th scope="col">Change</th></tr></thead><tbody><tr v-for="category in report.categories" :key="category.id"><th scope="row">{{ category.name }}</th><td><button class="value-link" @click="drill(undefined, category.id, 'expenses')">{{ formatCurrency(category.current) }}</button></td><td><button class="value-link" @click="drill(undefined, category.id, 'expenses', true)">{{ formatCurrency(category.previous) }}</button></td><td>{{ categoryChange(category.current, category.previous) }}</td></tr></tbody></table></div></details>
      </section>
      <section v-if="supportingTitle" ref="supportingSection" class="card details"><div class="card-header"><h2>Supporting transactions: {{ supportingTitle }}</h2></div><p class="card-body">{{ new Set(supporting.map(transaction => transaction.transactionId)).size }} parent transactions · {{ supporting.length }} allocations · sum {{ formatCurrency(supporting.reduce((sum, transaction) => sum + Math.round(transaction.amount * 100), 0) / 100) }}. Spending shows negative allocations, income shows positive allocations including refunds, and net cash flow shows both.</p><LoadingState v-if="detailLoading" /><StatePanel v-else-if="detailError" tone="error" title="Transactions could not be loaded" :message="detailError" /><StatePanel v-else-if="!supporting.length" title="No supporting transactions" message="This value is zero because no matching allocations were recorded." /><TransactionTable v-else :transactions="supporting" /></section>
    </template>
  </div>
</template>

<style scoped>
.controls { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1rem; padding: 1.25rem; margin-bottom: 1.25rem; align-items: end; }
.view-controls { grid-column: 1 / -1; }
.view-switch { display: flex; flex-wrap: wrap; gap: .5rem; }
.view-controls p { margin: .75rem 0 0; color: var(--muted); font-size: .85rem; }
.chart { padding: 1.25rem; margin-top: 1.25rem; }
.chart svg { display: block; width: 100%; min-width: 640px; height: auto; }
.chart-scroll { overflow-x: auto; }
.month-navigation { grid-column: 1 / -1; display: flex; flex-wrap: wrap; align-items: end; gap: .5rem; }
.partial-month { padding: .75rem 1rem; border-left: 3px solid #d97706; background: #fffbeb; color: #92400e; }
.comparison-controls { margin-block: 1rem; }
.comparison-controls p { color: var(--muted); font-size: .85rem; }
.comparison-legend { font-size: .85rem; color: var(--muted); }
.comparison-swatch { display: inline-block; width: 1.75rem; border-top: 2px dashed #475569; vertical-align: middle; margin-right: .35rem; }
.legend { display: flex; gap: .5rem; flex-wrap: wrap; }
.chart-point { cursor: pointer; }
.value-link { border: 0; padding: .3rem; background: transparent; color: var(--mint-800); text-decoration: underline; cursor: pointer; }
.details { margin-top: 1.25rem; overflow: hidden; }
.stat-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.stat-label { text-transform: capitalize; }
.chart-data summary { margin-block: 1rem; color: var(--mint-800); cursor: pointer; }
.category-comparisons { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 1.25rem; margin-block: 1.25rem; }
.category-comparisons h3 { margin: 0 0 .5rem; }
.category-comparisons p { font-size: .8rem; color: var(--muted); }
.category-bar { position: relative; display: flex; width: 100%; min-height: 2rem; align-items: center; margin-block: .35rem; border: 1px solid var(--line); border-radius: .3rem; background: #f8fafc; cursor: pointer; text-align: right; }
.category-bar span { position: absolute; inset: 0 auto 0 0; border-radius: .3rem; }
.current-bar { background: #a7f3d0; }
.previous-bar { background: #d1fae5; }
.category-bar strong { position: relative; margin-left: auto; padding: .3rem .5rem; color: #064e3b; }
@media (max-width: 720px) { .controls, .stat-grid { grid-template-columns: 1fr; } }
</style>
