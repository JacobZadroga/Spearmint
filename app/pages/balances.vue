<script setup lang="ts">
import type { AccountBalance } from '#shared/types'

useHead({ title: 'Account balances' })

const api = useSpearmintApi()
const { formatCurrency, amountClass } = useFormatters()
const balances = ref<AccountBalance[]>([])
const loading = ref(true)
const errorMessage = ref('')

const netBalance = computed(() => balances.value.reduce((sum, account) => sum + account.balance, 0))
const assets = computed(() => balances.value.filter(account => account.balance > 0).reduce((sum, account) => sum + account.balance, 0))
const liabilities = computed(() => balances.value.filter(account => account.balance < 0).reduce((sum, account) => sum + account.balance, 0))

async function load() {
  loading.value = true
  errorMessage.value = ''
  try {
    balances.value = await api.accounts.balances()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Unable to load balances.'
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<template>
  <div>
    <PageHeader
      eyebrow="Portfolio snapshot"
      title="Every balance, in one place."
      description="A current rollup of the activity recorded across your accounts."
    />

    <div class="stat-grid balance-stats">
      <article class="stat">
        <div class="stat-label">Net balance</div>
        <div :class="['stat-value', amountClass(netBalance)]">{{ formatCurrency(netBalance) }}</div>
        <div class="stat-detail">Across {{ balances.length }} accounts</div>
      </article>
      <article class="stat">
        <div class="stat-label">Positive balances</div>
        <div class="stat-value amount-positive">{{ formatCurrency(assets) }}</div>
        <div class="stat-detail">Cash and asset positions</div>
      </article>
      <article class="stat">
        <div class="stat-label">Negative balances</div>
        <div class="stat-value amount-negative">{{ formatCurrency(liabilities) }}</div>
        <div class="stat-detail">Credit and liability positions</div>
      </article>
    </div>

    <section class="card balance-card" aria-labelledby="balances-heading">
      <div class="card-header">
        <h2 id="balances-heading">Account balances</h2>
        <NuxtLink class="button button-secondary button-small" to="/admin">Manage accounts</NuxtLink>
      </div>
      <LoadingState v-if="loading" label="Calculating balances…" />
      <StatePanel v-else-if="errorMessage" tone="error" title="Balances could not be loaded" :message="errorMessage">
        <button class="button button-secondary button-small" type="button" @click="load">Try again</button>
      </StatePanel>
      <StatePanel v-else-if="!balances.length" title="No accounts yet" message="Create your first account to start tracking balances.">
        <NuxtLink class="button button-primary button-small" to="/admin">Add an account</NuxtLink>
      </StatePanel>
      <div v-else class="table-wrap">
        <table class="responsive">
          <thead>
            <tr>
              <th scope="col">Account</th>
              <th scope="col">Type</th>
              <th scope="col" class="number">Balance</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="account in balances" :key="account.id">
              <td data-label="Account"><strong>{{ account.name }}</strong></td>
              <td data-label="Type"><span class="tag">{{ account.type }}</span></td>
              <td data-label="Balance" :class="['number', amountClass(account.balance)]">{{ formatCurrency(account.balance) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </div>
</template>

<style scoped>
.balance-stats { grid-template-columns: 1.25fr 1fr 1fr; margin-bottom: 1.25rem; }
.balance-card { overflow: hidden; }
@media (max-width: 780px) { .balance-stats { grid-template-columns: 1fr; } }
</style>
