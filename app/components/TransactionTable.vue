<script setup lang="ts">
import type { Transaction } from '#shared/types'

withDefaults(defineProps<{
  transactions: Transaction[]
  showAccount?: boolean
  compact?: boolean
}>(), {
  showAccount: true,
  compact: false
})

const { formatCurrency, formatDate, amountClass } = useFormatters()
</script>

<template>
  <div class="table-wrap">
    <table :class="{ compact }">
      <thead>
        <tr>
          <th scope="col">Date</th>
          <th v-if="showAccount" scope="col">Account</th>
          <th scope="col">Description</th>
          <th scope="col">Category</th>
          <th scope="col" class="number">Amount</th>
          <th scope="col"><span class="sr-only">Open</span></th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="transaction in transactions" :key="transaction.id">
          <td data-label="Date">{{ formatDate(transaction.date) }}</td>
          <td v-if="showAccount" data-label="Account">{{ transaction.account }}</td>
          <td data-label="Description">
            <span class="description-cell">
              <NuxtLink class="row-link" :to="`/transaction-detail/${transaction.id}`">
                {{ transaction.description || 'No description' }}
              </NuxtLink>
              <span v-if="transaction.splitCount > 1" class="split-label">Split</span>
              <span v-for="tag in transaction.tags ?? []" :key="tag.id" class="tag">{{ tag.name }}</span>
            </span>
          </td>
          <td data-label="Category"><span class="tag">{{ transaction.category }}</span></td>
          <td data-label="Amount" :class="['number', amountClass(transaction.amount)]">
            {{ formatCurrency(transaction.amount) }}
          </td>
          <td class="row-action">
            <NuxtLink class="icon-button" :to="`/transaction-detail/${transaction.id}`" :aria-label="`Open transaction ${transaction.id}`">→</NuxtLink>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.description-cell { display: flex; align-items: center; flex-wrap: wrap; gap: .45rem; }
.split-label { display: inline-flex; padding: .12rem .42rem; border-radius: 999px; background: #e0f2fe; color: #075985; font-size: .64rem; font-weight: 800; letter-spacing: .06em; text-transform: uppercase; }
</style>
