<script setup lang="ts">
import type { Account, Category, Transaction, TransactionSplitSummary } from '#shared/types'
import { amountToCents, splitAmountsError, splitTotal } from '#shared/splits'
import { transactionAmountError } from '#shared/transaction-validation'

interface SplitDraft {
  id?: number
  amount: number | ''
  categoryId: number | ''
  description: string
}

useHead({ title: 'Transaction detail' })

const route = useRoute()
const api = useSpearmintApi()
const toast = useToast()
const { formatCurrency, formatDate, amountClass } = useFormatters()
const id = Number(route.params.id)
const transaction = ref<Transaction | null>(null)
const accounts = ref<Account[]>([])
const categories = ref<Category[]>([])
const splitSummary = ref<TransactionSplitSummary | null>(null)
const splitDrafts = ref<SplitDraft[]>([])
const loading = ref(true)
const saving = ref(false)
const splitsSaving = ref(false)
const deleting = ref(false)
const errorMessage = ref('')
const date = ref('')
const accountId = ref<number | ''>('')
const amount = ref<number | ''>('')
const description = ref('')
const categoryId = ref<number | ''>('')
const splitEditorOpen = ref(false)

const isSplit = computed(() => (splitSummary.value?.parts.length ?? 0) > 1)
const displayAmount = computed(() => splitSummary.value?.total ?? transaction.value?.amount ?? 0)
const allocatedTotal = computed(() => splitTotal(splitDrafts.value.map(part => Number(part.amount) || 0)))
const remainingAmount = computed(() => {
  const total = splitSummary.value?.total ?? 0
  return (amountToCents(total) - amountToCents(allocatedTotal.value)) / 100
})
const allocationError = computed(() => {
  if (!splitDrafts.value.length) return 'Add at least one allocation.'
  if (splitDrafts.value.some(part => part.amount === '' || part.categoryId === '')) return 'Complete the amount and category for every allocation.'
  return splitAmountsError(splitSummary.value?.total ?? 0, splitDrafts.value.map(part => Number(part.amount)))
})

async function load() {
  if (!Number.isInteger(id) || id < 1) {
    errorMessage.value = 'That transaction ID is not valid.'
    loading.value = false
    return
  }
  loading.value = true
  try {
    const [item, accountData, categoryData, allocation] = await Promise.all([
      api.transactions.one(id),
      api.accounts.all(),
      api.categories.all(),
      api.transactions.splits(id)
    ])
    transaction.value = item
    accounts.value = accountData
    categories.value = categoryData
    splitSummary.value = allocation
    syncMainFields(item)
    syncSplitDrafts()
    splitEditorOpen.value = allocation.parts.length > 1
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Transaction not found.'
  } finally {
    loading.value = false
  }
}

function syncMainFields(item: Transaction) {
  date.value = item.date
  accountId.value = item.accountId
  amount.value = item.amount
  description.value = item.description
  categoryId.value = item.categoryId
}

function syncSplitDrafts() {
  splitDrafts.value = (splitSummary.value?.parts ?? []).map(part => ({
    id: part.id,
    amount: part.amount,
    categoryId: part.categoryId,
    description: part.description
  }))
}

async function save() {
  if (!transaction.value || accountId.value === '') return
  if (!isSplit.value && (amount.value === '' || categoryId.value === '')) return
  if (!isSplit.value) {
    const amountError = transactionAmountError(Number(amount.value))
    if (amountError) {
      toast.show(amountError, 'error')
      return
    }
  }
  saving.value = true
  try {
    const update = {
      date: date.value,
      accountId: Number(accountId.value),
      ...(!isSplit.value
        ? {
            amount: Number(amount.value),
            description: description.value.trim(),
            categoryId: Number(categoryId.value)
          }
        : {})
    }
    transaction.value = await api.transactions.update(id, update)
    if (isSplit.value && splitSummary.value) {
      splitSummary.value = await api.transactions.saveSplits(id, splitSummary.value.parts.map(part => ({
        id: part.id,
        amount: part.amount,
        description: part.description,
        categoryId: part.categoryId
      })))
      const currentPart = splitSummary.value.parts.find(part => part.id === id) ?? splitSummary.value.parts[0]!
      transaction.value = currentPart
      syncSplitDrafts()
    } else if (transaction.value) {
      splitSummary.value = await api.transactions.splits(id)
      syncSplitDrafts()
    }
    syncMainFields(transaction.value)
    toast.show('Transaction updated.')
  } catch (error) {
    toast.show(error instanceof Error ? error.message : 'Unable to update transaction.', 'error')
  } finally {
    saving.value = false
  }
}

function openSplitEditor() {
  syncSplitDrafts()
  splitEditorOpen.value = true
  if (splitDrafts.value.length === 1) addSplitPart()
}

function addSplitPart() {
  if (splitDrafts.value.length >= 50) {
    toast.show('A transaction can have at most 50 allocations.', 'error')
    return
  }
  splitDrafts.value.push({
    amount: '',
    categoryId: categories.value.find(category => category.name.toLowerCase() === 'uncategorized')?.id
      ?? categories.value[0]?.id
      ?? '',
    description: ''
  })
}

function removeSplitPart(index: number) {
  const part = splitDrafts.value[index]
  if (part?.id === id) {
    toast.show('Keep the allocation used by this page; you can change all of its values.', 'error')
    return
  }
  splitDrafts.value.splice(index, 1)
}

function cancelSplitEditing() {
  syncSplitDrafts()
  splitEditorOpen.value = isSplit.value
}

async function saveSplits() {
  if (!splitSummary.value || allocationError.value) {
    toast.show(allocationError.value ?? 'The allocation is not valid.', 'error')
    return
  }

  splitsSaving.value = true
  try {
    splitSummary.value = await api.transactions.saveSplits(id, splitDrafts.value.map(part => ({
      ...(part.id !== undefined ? { id: part.id } : {}),
      amount: Number(part.amount),
      categoryId: Number(part.categoryId),
      description: part.description.trim()
    })))
    const currentPart = splitSummary.value.parts.find(part => part.id === id) ?? splitSummary.value.parts[0]!
    transaction.value = currentPart
    syncMainFields(currentPart)
    syncSplitDrafts()
    splitEditorOpen.value = splitSummary.value.parts.length > 1
    toast.show(splitSummary.value.parts.length > 1 ? 'Transaction split saved.' : 'Transaction merged into one allocation.')
  } catch (error) {
    toast.show(error instanceof Error ? error.message : 'Unable to save the transaction allocation.', 'error')
  } finally {
    splitsSaving.value = false
  }
}

async function removeTransaction() {
  if (!transaction.value) return
  const partWarning = isSplit.value ? ` and all ${splitSummary.value?.parts.length} allocations` : ''
  if (!confirm(`Delete transaction #${transaction.value.transactionId}${partWarning}? This cannot be undone.`)) return

  deleting.value = true
  try {
    await api.transactions.remove(id)
    toast.show('Transaction deleted.')
    await navigateTo('/transactions')
  } catch (error) {
    toast.show(error instanceof Error ? error.message : 'Unable to delete transaction.', 'error')
  } finally {
    deleting.value = false
  }
}

onMounted(load)
</script>

<template>
  <div>
    <PageHeader
      eyebrow="Transaction record"
      :title="transaction ? transaction.description || `Transaction #${id}` : 'Transaction detail'"
      description="Review the complete record or make a correction."
    >
      <template #actions>
        <NuxtLink class="button button-secondary" to="/transactions">← Back to search</NuxtLink>
      </template>
    </PageHeader>

    <LoadingState v-if="loading" label="Loading transaction…" />
    <StatePanel v-else-if="errorMessage || !transaction" tone="error" title="Transaction not found" :message="errorMessage">
      <NuxtLink class="button button-secondary button-small" to="/transactions">Return to search</NuxtLink>
    </StatePanel>

    <div v-else class="panel-grid detail-grid">
      <section class="card span-12" aria-labelledby="detail-heading">
        <div class="detail-hero">
          <span class="record-id">Transaction #{{ transaction.transactionId }}</span>
          <strong :class="amountClass(displayAmount)">{{ formatCurrency(displayAmount) }}</strong>
          <span>
            {{ formatDate(transaction.date) }} · {{ transaction.account }}
            <template v-if="isSplit"> · {{ splitSummary?.parts.length }} allocations</template>
          </span>
        </div>
        <form class="card-body" @submit.prevent="save">
          <h2 id="detail-heading" class="section-title">Edit transaction</h2>
          <div class="edit-fields">
            <label class="field">
              <span>Date</span>
              <input v-model="date" class="input" type="date" required>
            </label>
            <label class="field">
              <span>Account</span>
              <select v-model="accountId" class="select" required>
                <option value="" disabled>Select an account…</option>
                <option v-for="account in accounts" :key="account.id" :value="account.id">{{ account.name }}</option>
              </select>
            </label>
            <template v-if="!isSplit">
              <label class="field">
                <span>Amount</span>
                <input v-model.number="amount" class="input" type="number" inputmode="decimal" step="0.01" required>
                <small class="field-hint">Negative for spending; positive for income.</small>
              </label>
              <label class="field">
                <span>Category</span>
                <select v-model="categoryId" class="select" required>
                  <option value="" disabled>Select a category…</option>
                  <option v-for="category in categories" :key="category.id" :value="category.id">{{ category.name }}</option>
                </select>
              </label>
              <label class="field description-field">
                <span>Description</span>
                <textarea v-model="description" class="textarea" maxlength="1000" />
              </label>
            </template>
            <div v-else class="split-edit-note">
              Amounts, categories, and descriptions are managed together in the allocation editor below.
              <button class="inline-button" type="button" @click="splitEditorOpen = true">Edit allocations</button>
            </div>
          </div>
          <div class="form-actions">
            <button class="button button-primary" type="submit" :disabled="saving || accountId === '' || (!isSplit && (amount === '' || categoryId === ''))">
              {{ saving ? 'Saving…' : 'Save changes' }}
            </button>
          </div>
        </form>
      </section>

      <section class="card span-12 split-card" aria-labelledby="split-heading">
        <div class="card-header">
          <div>
            <h2 id="split-heading">Transaction allocation</h2>
            <p v-if="isSplit">This transaction is divided across {{ splitSummary?.parts.length }} categories.</p>
            <p v-else>Divide this transaction between multiple categories without changing its total.</p>
          </div>
          <span v-if="isSplit" class="tag">Split</span>
          <button v-else-if="!splitEditorOpen" class="button button-secondary button-small" type="button" @click="openSplitEditor">
            Split transaction
          </button>
        </div>

        <div v-if="splitEditorOpen" class="card-body">
          <div class="allocation-summary">
            <div>
              <span>Original total</span>
              <strong>{{ formatCurrency(splitSummary?.total ?? 0) }}</strong>
            </div>
            <div>
              <span>Allocated</span>
              <strong>{{ formatCurrency(allocatedTotal) }}</strong>
            </div>
            <div>
              <span>Remaining</span>
              <strong :class="amountClass(remainingAmount)">{{ formatCurrency(remainingAmount) }}</strong>
            </div>
          </div>

          <div class="allocation-list">
            <article v-for="(part, index) in splitDrafts" :key="part.id ?? `new-${index}`" class="allocation-row">
              <span class="allocation-number">{{ index + 1 }}</span>
              <label class="field">
                <span>Amount</span>
                <input v-model.number="part.amount" class="input" type="number" inputmode="decimal" step="0.01" required>
              </label>
              <label class="field">
                <span>Category</span>
                <select v-model="part.categoryId" class="select" required>
                  <option value="" disabled>Select a category…</option>
                  <option v-for="category in categories" :key="category.id" :value="category.id">{{ category.name }}</option>
                </select>
              </label>
              <label class="field allocation-description">
                <span>Description</span>
                <input v-model="part.description" class="input" maxlength="1000" placeholder="Optional note or merchant">
              </label>
              <button
                class="icon-button allocation-remove"
                type="button"
                :disabled="part.id === id"
                :aria-label="`Remove allocation ${index + 1}`"
                :title="part.id === id ? 'This allocation anchors the current page' : 'Remove allocation'"
                @click="removeSplitPart(index)"
              >×</button>
            </article>
          </div>

          <p v-if="allocationError" class="allocation-error" role="alert">{{ allocationError }}</p>
          <p v-else class="allocation-valid">The allocations match the original transaction total.</p>

          <div class="form-actions allocation-actions">
            <button class="button button-secondary" type="button" :disabled="splitsSaving" @click="addSplitPart">Add another part</button>
            <button class="button button-primary" type="button" :disabled="splitsSaving || Boolean(allocationError)" @click="saveSplits">
              {{ splitsSaving ? 'Saving allocation…' : 'Save allocation' }}
            </button>
            <button class="button button-secondary" type="button" :disabled="splitsSaving" @click="cancelSplitEditing">Cancel</button>
          </div>
        </div>
      </section>

      <TransactionTags v-if="splitSummary" :parts="splitSummary.parts" :disabled="saving || splitsSaving || deleting" />

      <section class="card span-12 danger-zone" aria-labelledby="delete-heading">
        <div>
          <h2 id="delete-heading">Delete transaction</h2>
          <p>Permanently remove this transaction from Spearmint. This action cannot be undone.</p>
        </div>
        <button class="button button-danger" type="button" :disabled="deleting" @click="removeTransaction">
          {{ deleting ? 'Deleting…' : 'Delete transaction' }}
        </button>
      </section>
    </div>
  </div>
</template>

<style scoped>
.detail-grid { align-items: start; }
.detail-hero { display: grid; gap: .3rem; padding: clamp(1.5rem, 4vw, 2.5rem); background: linear-gradient(145deg, var(--mint-950), var(--mint-800)); color: white; border-radius: var(--radius-lg) var(--radius-lg) 0 0; }
.detail-hero strong { font-size: clamp(2.3rem, 6vw, 4.5rem); line-height: 1; letter-spacing: -.055em; }
.detail-hero .amount-positive { color: #7bf2c5; }
.detail-hero .amount-negative { color: #ffabb2; }
.detail-hero > span:last-child { color: #c8e2de; }
.record-id { color: var(--mint-300); font-size: .72rem; font-weight: 800; letter-spacing: .12em; }
.section-title { margin: 0 0 1rem; font-size: 1rem; }
.edit-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
.description-field { grid-column: 1 / -1; }
.field-hint { color: var(--muted); font-size: .72rem; }
.split-edit-note { grid-column: 1 / -1; padding: .9rem 1rem; border-radius: var(--radius-sm); background: var(--mint-50); color: var(--mint-800); font-size: .82rem; }
.inline-button { padding: 0; border: 0; background: transparent; color: var(--mint-800); cursor: pointer; font-weight: 800; text-decoration: underline; text-underline-offset: .18rem; }
.split-card { overflow: hidden; }
.split-card .card-header p { margin: .2rem 0 0; color: var(--muted); font-size: .78rem; }
.allocation-summary { display: grid; grid-template-columns: repeat(3, 1fr); gap: .75rem; margin-bottom: 1rem; }
.allocation-summary > div { display: grid; gap: .15rem; padding: .85rem 1rem; border: 1px solid var(--line); border-radius: var(--radius-sm); background: #fbfdfc; }
.allocation-summary span { color: var(--muted); font-size: .68rem; font-weight: 750; letter-spacing: .07em; text-transform: uppercase; }
.allocation-summary strong { font-size: 1.05rem; }
.allocation-list { display: grid; gap: .75rem; }
.allocation-row { display: grid; grid-template-columns: 2rem minmax(8rem, .7fr) minmax(10rem, .9fr) minmax(12rem, 1.4fr) 2.5rem; align-items: end; gap: .75rem; padding: .9rem; border: 1px solid var(--line); border-radius: var(--radius); background: #fbfdfc; }
.allocation-number { display: grid; width: 2rem; aspect-ratio: 1; place-items: center; align-self: center; border-radius: 50%; background: var(--mint-100); color: var(--mint-800); font-size: .75rem; font-weight: 900; }
.allocation-remove { align-self: end; color: var(--danger); }
.allocation-remove:disabled { cursor: not-allowed; opacity: .35; }
.allocation-error, .allocation-valid { margin: 1rem 0 0; padding: .75rem .9rem; border-radius: var(--radius-sm); font-size: .8rem; }
.allocation-error { background: var(--danger-soft); color: var(--danger); }
.allocation-valid { background: var(--mint-50); color: var(--mint-800); }
.danger-zone { display: flex; align-items: center; justify-content: space-between; gap: 1.5rem; padding: 1.25rem 1.5rem; border-color: #fecdd3; background: var(--danger-soft); }
.danger-zone h2 { margin: 0; color: var(--danger); font-size: 1rem; }
.danger-zone p { margin: .2rem 0 0; color: #7f3940; font-size: .8rem; }
@media (max-width: 560px) {
  .edit-fields { grid-template-columns: 1fr; }
  .description-field { grid-column: auto; }
  .allocation-summary { grid-template-columns: 1fr; }
  .allocation-row { grid-template-columns: 2rem 1fr 2.5rem; }
  .allocation-row .field { grid-column: 2 / 3; }
  .allocation-number { grid-column: 1; grid-row: 1; }
  .allocation-remove { grid-column: 3; grid-row: 1; }
  .danger-zone { align-items: stretch; flex-direction: column; }
}
@media (max-width: 900px) and (min-width: 561px) {
  .allocation-row { grid-template-columns: 2rem repeat(2, minmax(0, 1fr)) 2.5rem; }
  .allocation-description { grid-column: 2 / 4; }
}
</style>
