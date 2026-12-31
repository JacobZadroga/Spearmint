<script setup lang="ts">
import { ASSET_TYPES, LIABILITY_TYPES, type WealthOverview, type WealthPosition, type WealthType, type WealthValuation } from '#shared/wealth'
useHead({ title: 'Assets and liabilities' })
const { formatCurrency } = useFormatters()
const today = new Date().toISOString().slice(0, 10)
const asOf = ref(today)
const overview = ref<WealthOverview | null>(null)
const busy = ref(false)
const errorMessage = ref('')
const notice = ref('')
const form = reactive({ name: '', type: 'Real estate' as WealthType, notes: '', date: today, amount: '' })
const selected = ref<WealthPosition | null>(null)
const history = ref<WealthValuation[]>([])
const valuation = reactive({ date: today, amount: '' })
const edit = reactive({ name: '', notes: '' })
const money = (cents: number) => formatCurrency(cents / 100)
function cents(amount: string) {
  const value = String(amount).trim()
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(value)) throw new Error('Enter a nonnegative amount with up to two decimal places.')
  const [whole = '', fraction = ''] = value.split('.')
  const result = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  if (result > 999_999_999_999) throw new Error('Amount is too large.')
  return result
}
async function refresh() {
  overview.value = await $fetch<WealthOverview>('/api/wealth', { query: { asOf: asOf.value } })
}
async function run(action: () => Promise<void>) {
  busy.value = true
  errorMessage.value = ''
  notice.value = ''
  try { await action() } catch (error) { errorMessage.value = error instanceof Error ? error.message : 'Request failed.' }
  finally { busy.value = false }
}
async function load() {
  await run(async () => { overview.value = null; await refresh() })
}
async function add() {
  await run(async () => {
    await $fetch('/api/wealth', { method: 'POST', body: { name: form.name, type: form.type, notes: form.notes, date: form.date, valueCents: cents(form.amount) } })
    form.name = ''; form.notes = ''; form.amount = ''
    notice.value = 'Position added.'
    await refresh()
  })
}
async function open(position: WealthPosition) {
  await run(async () => {
    history.value = await $fetch<WealthValuation[]>(`/api/wealth/${position.id}/valuations`)
    selected.value = position
    edit.name = position.name; edit.notes = position.notes
    valuation.date = today; valuation.amount = position.valueCents === null ? '' : (position.valueCents / 100).toFixed(2)
  })
}
async function saveDetails() {
  const position = selected.value
  if (!position) return
  await run(async () => {
    await $fetch(`/api/wealth/${position.id}`, { method: 'PUT', body: { ...edit, type: position.type } })
    selected.value = { ...position, ...edit }
    notice.value = 'Details saved.'
    await refresh()
  })
}
async function saveValue() {
  const position = selected.value
  if (!position || (history.value.some(item => item.date === valuation.date) && !confirm('Replace this date’s existing valuation?'))) return
  await run(async () => {
    const row = { date: valuation.date, valueCents: cents(valuation.amount) }
    await $fetch(`/api/wealth/${position.id}/valuations`, { method: 'PUT', body: row })
    history.value = [row, ...history.value.filter(item => item.date !== row.date)].sort((a, b) => b.date.localeCompare(a.date))
    notice.value = 'Valuation saved.'
    await refresh()
  })
}
onMounted(load)
</script>
<template>
  <div>
    <PageHeader eyebrow="Wealth" title="Assets and liabilities" description="Track what you own and owe over time." />
    <p>Manual net worth is separate from transaction-derived <NuxtLink to="/balances">ledger balances</NuxtLink>. Enter debts as positive amounts; they are subtracted. Do not count the same holding twice.</p>
    <p v-if="errorMessage" role="alert">{{ errorMessage }}</p><p v-if="notice" role="status">{{ notice }}</p>
    <form class="card card-body wealth-section" @submit.prevent="load"><label class="field"><span>As of</span><input v-model="asOf" class="input" type="date" required :disabled="busy"></label><button class="button button-secondary" type="submit" :disabled="busy">View snapshot</button></form>
    <LoadingState v-if="busy" label="Working…" />
    <template v-if="overview">
      <div class="stat-grid wealth-section">
        <article class="stat"><div class="stat-label">Manual net worth</div><div class="stat-value">{{ money(overview.netWorthCents) }}</div><div class="stat-detail">{{ overview.asOf }}</div></article>
        <article class="stat"><div class="stat-label">Assets</div><div class="stat-value amount-positive">{{ money(overview.assetsCents) }}</div></article>
        <article class="stat"><div class="stat-label">Liabilities</div><div class="stat-value amount-negative">{{ money(overview.liabilitiesCents) }}</div></article>
      </div>
      <p v-if="overview.unvaluedCount">{{ overview.unvaluedCount }} position(s) have no valuation by this date and are excluded.</p>
      <section v-for="kind in ['asset', 'liability']" :key="kind" class="card wealth-section">
        <div class="card-header"><h2>{{ kind === 'asset' ? 'Assets' : 'Liabilities' }}</h2></div>
        <div class="table-wrap">
          <table class="responsive"><thead><tr><th>Name</th><th>Type</th><th>Valued on</th><th>Value</th><th>Manage</th></tr></thead>
            <tbody><tr v-for="position in overview.positions.filter(item => item.kind === kind)" :key="position.id"><td data-label="Name">{{ position.name }}</td><td data-label="Type">{{ position.type }}</td><td data-label="Valued on">{{ position.valuedOn ?? 'Not yet valued' }}</td><td data-label="Value">{{ position.valueCents === null ? '—' : money(position.valueCents) }}</td><td data-label="Manage"><button class="button button-secondary button-small" type="button" :disabled="busy" @click="open(position)">History / edit</button></td></tr></tbody>
          </table>
        </div>
      </section>
    </template>
    <section v-if="selected" class="card wealth-section">
      <div class="card-header"><h2>{{ selected.name }}</h2><button class="button button-secondary" type="button" :disabled="busy" @click="selected = null">Close</button></div>
      <div class="card-body">
        <form class="wealth-form" @submit.prevent="saveDetails"><label class="field"><span>Name</span><input v-model="edit.name" class="input" required maxlength="255" :disabled="busy"></label><label class="field"><span>Notes</span><textarea v-model="edit.notes" class="textarea" maxlength="2000" :disabled="busy" /></label><button class="button button-secondary" type="submit" :disabled="busy">Save details</button></form>
        <div class="divider" /><h3>Record valuation</h3><p>Use zero for a sold asset or paid-off debt.</p>
        <form class="wealth-form" @submit.prevent="saveValue"><label class="field"><span>Date</span><input v-model="valuation.date" class="input" type="date" required :disabled="busy"></label><label class="field"><span>Value or outstanding balance</span><input v-model="valuation.amount" class="input" inputmode="decimal" required :disabled="busy"></label><button class="button button-primary" type="submit" :disabled="busy">Save valuation</button></form>
        <h3>History</h3><div class="table-wrap"><table><thead><tr><th>Date</th><th>Value</th><th>Edit</th></tr></thead><tbody><tr v-for="row in history" :key="row.date"><td>{{ row.date }}</td><td>{{ money(row.valueCents) }}</td><td><button class="button button-secondary button-small" type="button" :disabled="busy" @click="valuation.date = row.date; valuation.amount = (row.valueCents / 100).toFixed(2)">Correct</button></td></tr></tbody></table></div>
      </div>
    </section>
    <section class="card wealth-section"><div class="card-header"><h2>Add a position</h2></div>
      <form class="card-body wealth-form" @submit.prevent="add">
        <label class="field"><span>Name</span><input v-model="form.name" class="input" maxlength="255" required :disabled="busy"></label>
        <label class="field"><span>Type</span><select v-model="form.type" class="select" :disabled="busy"><optgroup label="Assets"><option v-for="type in ASSET_TYPES" :key="type">{{ type }}</option></optgroup><optgroup label="Liabilities"><option v-for="type in LIABILITY_TYPES" :key="type">{{ type }}</option></optgroup></select></label>
        <label class="field"><span>Valuation date</span><input v-model="form.date" type="date" class="input" required :disabled="busy"></label>
        <label class="field"><span>Value or outstanding debt</span><input v-model="form.amount" class="input" inputmode="decimal" placeholder="0.00" required :disabled="busy"></label>
        <label class="field"><span>Notes</span><textarea v-model="form.notes" class="textarea" maxlength="2000" :disabled="busy" /></label>
        <button class="button button-primary" type="submit" :disabled="busy">Add position</button>
      </form>
    </section>
  </div>
</template>
<style scoped>
.wealth-section { margin-block: 1rem; }
.wealth-form { display: grid; gap: .8rem; }
</style>
