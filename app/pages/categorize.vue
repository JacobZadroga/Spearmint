<script setup lang="ts">
import type { Category, Transaction, TransactionSplitSummary } from '#shared/types'
import { amountToCents, splitAmountsError, splitTotal } from '#shared/splits'

interface SplitDraft {
  id?: number
  amount: number | ''
  categoryId: number | ''
  description: string
}

useHead({ title: 'Categorize transactions' })

const api = useSpearmintApi()
const toast = useToast()
const { formatCurrency, formatDate, amountClass } = useFormatters()
const categories = ref<Category[]>([])
const transactions = ref<Transaction[]>([])
const loading = ref(true)
const saving = ref(false)
const splitLoading = ref(false)
const splitsSaving = ref(false)
const errorMessage = ref('')
const selectedCategoryId = ref<number | ''>('')
const description = ref('')
const splitEditorOpen = ref(false)
const splitSummary = ref<TransactionSplitSummary | null>(null)
const splitDrafts = ref<SplitDraft[]>([])
const initialCount = ref(0)
const reviewed = ref(0)

const current = computed(() => transactions.value[0])
const { watchTransaction, stop: stopAiRefresh, error: aiError } = useStoredAiCategory(
  (id, signal) => api.transactions.one(id, signal),
  (transaction) => {
    if (current.value?.id !== transaction.id || saving.value || splitsSaving.value) return
    current.value.categorySuggestion = transaction.categorySuggestion
  }
)
onBeforeRouteLeave(stopAiRefresh)
const availableCategories = computed(() => categories.value.filter(item => item.name.toLowerCase() !== 'uncategorized'))
const categorySuggestion = computed(() => current.value?.categorySuggestion ?? null)
const suggestedCategoryId = computed(() => availableCategories.value.find(category => category.id === categorySuggestion.value?.categoryId)?.id)
const uncategorizedCategoryId = computed(() => categories.value.find(item => item.name.toLowerCase() === 'uncategorized')?.id)
const progress = computed(() => initialCount.value ? reviewed.value / initialCount.value * 100 : 100)
const allocatedTotal = computed(() => splitTotal(splitDrafts.value.map(part => Number(part.amount) || 0)))
const remainingAmount = computed(() => {
  const total = splitSummary.value?.total ?? current.value?.amount ?? 0
  return (amountToCents(total) - amountToCents(allocatedTotal.value)) / 100
})
const allocationError = computed(() => {
  if (splitDrafts.value.length < 2) return 'A split transaction needs at least two allocations.'
  if (splitDrafts.value.some(part => part.amount === '' || part.categoryId === '')) {
    return 'Complete the amount and category for every allocation.'
  }
  return splitAmountsError(
    splitSummary.value?.total ?? current.value?.amount ?? 0,
    splitDrafts.value.map(part => Number(part.amount))
  )
})

async function load() {
  loading.value = true
  errorMessage.value = ''
  try {
    categories.value = await api.categories.all()
    const uncategorized = categories.value.find(item => item.name.toLowerCase() === 'uncategorized')
    if (!uncategorized) throw new Error('Create an “Uncategorized” category before using this view.')
    transactions.value = await api.transactions.all({ categoryId: uncategorized.id })
    initialCount.value = transactions.value.length
    reviewed.value = 0
    syncCurrent()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to load uncategorized transactions.'
  } finally {
    loading.value = false
  }
}

function syncCurrent() {
  stopAiRefresh()
  selectedCategoryId.value = ''
  description.value = current.value?.description ?? ''
  splitEditorOpen.value = false
  splitSummary.value = null
  splitDrafts.value = []
  if (current.value) watchTransaction(current.value.id)
}

async function save(categoryId = selectedCategoryId.value) {
  if (saving.value) return
  if (!current.value || categoryId === '') {
    toast.show('Choose a category first.', 'error')
    return
  }
  saving.value = true
  try {
    await api.transactions.update(current.value.id, {
      categoryId: Number(categoryId),
      description: description.value.trim()
    })
    transactions.value.shift()
    reviewed.value += 1
    toast.show('Transaction categorized.')
    syncCurrent()
  } catch (error) {
    toast.show(error instanceof Error ? error.message : 'Unable to save this transaction.', 'error')
  } finally {
    saving.value = false
  }
}

async function openSplitEditor() {
  if (!current.value || splitLoading.value) return
  splitLoading.value = true
  try {
    splitSummary.value = await api.transactions.splits(current.value.id)
    splitDrafts.value = splitSummary.value.parts.map(part => ({
      id: part.id,
      amount: part.amount,
      categoryId: part.categoryId === uncategorizedCategoryId.value ? '' : part.categoryId,
      description: part.description
    }))
    if (splitDrafts.value.length === 1) addSplitPart()
    splitEditorOpen.value = true
  } catch (error) {
    toast.show(error instanceof Error ? error.message : 'Unable to load the transaction allocation.', 'error')
  } finally {
    splitLoading.value = false
  }
}

function addSplitPart() {
  if (splitDrafts.value.length >= 50) {
    toast.show('A transaction can have at most 50 allocations.', 'error')
    return
  }
  splitDrafts.value.push({ amount: '', categoryId: '', description: '' })
}

function removeSplitPart(index: number) {
  if (splitDrafts.value.length <= 2) {
    toast.show('A split transaction needs at least two allocations.', 'error')
    return
  }
  splitDrafts.value.splice(index, 1)
}

function cancelSplitEditing() {
  splitEditorOpen.value = false
  splitSummary.value = null
  splitDrafts.value = []
}

async function saveSplits() {
  if (!current.value || !splitSummary.value || allocationError.value) {
    toast.show(allocationError.value ?? 'The allocation is not valid.', 'error')
    return
  }

  splitsSaving.value = true
  const parentTransactionId = current.value.transactionId
  try {
    const saved = await api.transactions.saveSplits(current.value.id, splitDrafts.value.map(part => ({
      ...(part.id !== undefined ? { id: part.id } : {}),
      amount: Number(part.amount),
      categoryId: Number(part.categoryId),
      description: part.description.trim()
    })))
    const resolvedQueueItems = transactions.value.filter(item => item.transactionId === parentTransactionId).length
    transactions.value = transactions.value.filter(item => item.transactionId !== parentTransactionId)
    reviewed.value += resolvedQueueItems
    toast.show(`Transaction split into ${saved.parts.length} categorized allocations.`)
    syncCurrent()
  } catch (error) {
    toast.show(error instanceof Error ? error.message : 'Unable to save the transaction allocation.', 'error')
  } finally {
    splitsSaving.value = false
  }
}

function skip() {
  if (transactions.value.length < 2) {
    toast.show('This is the last transaction in the queue.', 'error')
    return
  }
  const skipped = transactions.value.shift()
  if (skipped) transactions.value.push(skipped)
  syncCurrent()
}

onMounted(load)
</script>

<template>
  <div>
    <PageHeader
      eyebrow="Review queue"
      title="Turn uncategorized into understood."
      description="Review one transaction at a time and choose its category."
    >
      <template #actions>
        <span class="queue-count">{{ transactions.length }} remaining</span>
      </template>
    </PageHeader>

    <div class="progress-track" role="progressbar" :aria-valuenow="progress" aria-valuemin="0" aria-valuemax="100">
      <span :style="{ width: `${progress}%` }" />
    </div>

    <LoadingState v-if="loading" label="Preparing your review queue…" />
    <StatePanel v-else-if="errorMessage" tone="error" title="The review queue could not be loaded" :message="errorMessage">
      <button class="button button-secondary button-small" type="button" @click="load">Try again</button>
    </StatePanel>
    <StatePanel
      v-else-if="!current"
      title="You’re all caught up"
      message="Every recorded transaction has a category."
    >
      <NuxtLink class="button button-primary button-small" to="/transactions">View all transactions</NuxtLink>
    </StatePanel>

    <div v-else class="panel-grid review-grid">
      <section class="card span-12 transaction-review" aria-labelledby="review-heading">
        <div class="review-top">
          <div>
            <p class="eyebrow">Transaction #{{ current.id }}</p>
            <h2 id="review-heading">{{ current.description || 'No description' }}</h2>
            <p>{{ formatDate(current.date) }} · {{ current.account }}</p>
          </div>
          <strong :class="['review-amount', amountClass(current.amount)]">{{ formatCurrency(current.amount) }}</strong>
        </div>

        <div v-if="!splitEditorOpen" class="card-body">
          <label class="field">
            <span>Description</span>
            <input v-model="description" class="input" maxlength="1000">
          </label>
          <label class="field category-field">
            <span>Choose a category</span>
            <select v-model="selectedCategoryId" class="select">
              <option value="" disabled>Select a category…</option>
              <option v-for="category in availableCategories" :key="category.id" :value="category.id">
                {{ category.name }}
              </option>
            </select>
          </label>
          <div class="ai-suggestion" role="status" aria-live="polite">
            <template v-if="categorySuggestion">
              <p v-if="suggestedCategoryId"><strong>Suggested category: {{ categorySuggestion.categoryName }}</strong></p>
              <p v-else><strong>No suitable category was suggested.</strong></p>
              <p>{{ categorySuggestion.reason }}</p>
              <p>Confidence: {{ categorySuggestion.confidence }}<template v-if="categorySuggestion.confidenceScore !== null"> ({{ categorySuggestion.confidenceScore }}%)</template></p>
            </template>
            <p v-else>No suggestion yet. Ask your connected AI to process pending Spearmint transactions, or choose a category yourself.</p>
            <p v-if="aiError">{{ aiError }}</p>
          </div>
          <div class="form-actions">
            <button class="button button-primary" type="button" :disabled="saving || !suggestedCategoryId" @click="suggestedCategoryId && save(suggestedCategoryId)">
              Save suggestion &amp; next
            </button>
            <button class="button button-primary" type="button" :disabled="saving || selectedCategoryId === ''" @click="save()">
              {{ saving ? 'Saving…' : 'Save & next' }}
            </button>
            <button class="button button-secondary" type="button" :disabled="saving" @click="skip">Skip for now</button>
            <button class="button button-secondary" type="button" :disabled="saving || splitLoading" @click="openSplitEditor">
              {{ splitLoading ? 'Loading allocation…' : current.splitCount > 1 ? 'Edit split allocation' : 'Split transaction' }}
            </button>
            <NuxtLink class="button button-secondary" :to="`/transaction-detail/${current.id}`">Full details</NuxtLink>
          </div>
        </div>

        <div v-else class="card-body split-editor">
          <div class="split-heading">
            <div>
              <h3>Split and categorize</h3>
              <p>Divide the original total across two or more categories.</p>
            </div>
            <span class="tag">{{ splitDrafts.length }} allocations</span>
          </div>

          <div class="allocation-summary">
            <div>
              <span>Original total</span>
              <strong>{{ formatCurrency(splitSummary?.total ?? current.amount) }}</strong>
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
                  <option v-for="category in availableCategories" :key="category.id" :value="category.id">{{ category.name }}</option>
                </select>
              </label>
              <label class="field allocation-description">
                <span>Description</span>
                <input v-model="part.description" class="input" maxlength="1000" placeholder="Optional note or merchant">
              </label>
              <button class="icon-button allocation-remove" type="button" :aria-label="`Remove allocation ${index + 1}`" @click="removeSplitPart(index)">×</button>
            </article>
          </div>

          <p v-if="allocationError" class="allocation-error" role="alert">{{ allocationError }}</p>
          <p v-else class="allocation-valid">The allocations match the original transaction total.</p>

          <div class="form-actions allocation-actions">
            <button class="button button-secondary" type="button" :disabled="splitsSaving" @click="addSplitPart">Add another part</button>
            <button class="button button-primary" type="button" :disabled="splitsSaving || Boolean(allocationError)" @click="saveSplits">
              {{ splitsSaving ? 'Saving split…' : 'Save split & next' }}
            </button>
            <button class="button button-secondary" type="button" :disabled="splitsSaving" @click="cancelSplitEditing">Cancel</button>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.queue-count { padding: .45rem .75rem; border: 1px solid #b7d8d2; border-radius: 999px; background: var(--mint-50); color: var(--mint-800); font-size: .8rem; font-weight: 750; }
.progress-track { height: .45rem; margin: -1rem 0 1.5rem; overflow: hidden; border-radius: 999px; background: #deebe8; }
.progress-track span { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, var(--mint-700), var(--mint-300)); transition: width .3s ease; }
.review-grid { align-items: start; }
.transaction-review { overflow: hidden; }
.review-top { display: flex; align-items: start; justify-content: space-between; gap: 1.5rem; padding: clamp(1.5rem, 4vw, 2.5rem); background: linear-gradient(145deg, var(--mint-950), var(--mint-800)); color: white; }
.review-top .eyebrow { margin: 0 0 .7rem; color: var(--mint-300); font-size: .7rem; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; }
.review-top h2 { max-width: 24ch; margin: 0; font-size: clamp(1.45rem, 3vw, 2.25rem); line-height: 1.15; letter-spacing: -.035em; }
.review-top p:last-child { margin: .65rem 0 0; color: #cce5e1; }
.review-amount { font-size: clamp(1.35rem, 3vw, 2rem); white-space: nowrap; }
.review-top .amount-positive { color: #7bf2c5; }
.review-top .amount-negative { color: #ffabb2; }
.category-field { margin-top: 1rem; }
.ai-suggestion p { margin: .7rem 0 0; color: var(--muted); font-size: .8rem; }
.split-editor { display: grid; gap: 1rem; }
.split-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 1rem; }
.split-heading h3 { margin: 0; font-size: 1rem; }
.split-heading p { margin: .2rem 0 0; color: var(--muted); font-size: .78rem; }
.allocation-summary { display: grid; grid-template-columns: repeat(3, 1fr); gap: .65rem; }
.allocation-summary > div { display: grid; gap: .15rem; padding: .75rem .85rem; border: 1px solid var(--line); border-radius: var(--radius-sm); background: #fbfdfc; }
.allocation-summary span { color: var(--muted); font-size: .64rem; font-weight: 750; letter-spacing: .07em; text-transform: uppercase; }
.allocation-summary strong { font-size: .95rem; }
.allocation-list { display: grid; gap: .75rem; }
.allocation-row { display: grid; grid-template-columns: 1.8rem minmax(7rem, .7fr) minmax(9rem, 1fr) minmax(11rem, 1.3fr) 2.4rem; align-items: end; gap: .65rem; padding: .8rem; border: 1px solid var(--line); border-radius: var(--radius-sm); background: #fbfdfc; }
.allocation-number { display: grid; width: 1.8rem; aspect-ratio: 1; place-items: center; align-self: center; border-radius: 50%; background: var(--mint-100); color: var(--mint-800); font-size: .7rem; font-weight: 900; }
.allocation-remove { align-self: end; color: var(--danger); }
.allocation-error, .allocation-valid { margin: 0; padding: .7rem .8rem; border-radius: var(--radius-sm); font-size: .78rem; }
.allocation-error { background: var(--danger-soft); color: var(--danger); }
.allocation-valid { background: var(--mint-50); color: var(--mint-800); }
.allocation-actions { margin-top: 0; }
@media (max-width: 560px) {
  .review-top { flex-direction: column; }
  .allocation-summary { grid-template-columns: 1fr; }
  .allocation-row { grid-template-columns: 1.8rem 1fr 2.4rem; }
  .allocation-row .field { grid-column: 2 / 3; }
  .allocation-number { grid-column: 1; grid-row: 1; }
  .allocation-remove { grid-column: 3; grid-row: 1; }
}
@media (max-width: 900px) and (min-width: 561px) {
  .allocation-row { grid-template-columns: 1.8rem repeat(2, minmax(0, 1fr)) 2.4rem; }
  .allocation-description { grid-column: 2 / 4; }
}
</style>
