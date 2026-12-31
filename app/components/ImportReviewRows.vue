<script setup lang="ts">
import type { ImportTransaction } from '#shared/types'

defineProps<{
  rows: Array<{
    line: number
    errors: string[]
    transaction: ImportTransaction | null
    categoryName: string
    unknownCategoryName: string
    duplicate: boolean
  }>
  importing: boolean
  formatDate: (date: string) => string
  formatCurrency: (amount: number) => string
}>()

const included = defineModel<number[]>('included', { required: true })
</script>

<template>
  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th scope="col">Date</th>
          <th scope="col">Description</th>
          <th scope="col">Category</th>
          <th scope="col" class="number">Amount</th>
          <th scope="col">Review</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.line" :class="{ invalid: !row.transaction }">
          <template v-if="row.transaction">
            <td>{{ formatDate(row.transaction.date) }}</td>
            <td>{{ row.transaction.description }}</td>
            <td>
              <span class="tag">{{ row.categoryName }}</span>
              <small v-if="row.unknownCategoryName" class="warning">Unknown category “{{ row.unknownCategoryName }}”.</small>
            </td>
            <td class="number">{{ formatCurrency(row.transaction.amount) }}</td>
            <td>
              <template v-if="row.duplicate">
                <p class="duplicate-label">Likely duplicate</p>
                <label>
                  <input v-model="included" type="checkbox" :value="row.line" :disabled="importing">
                  Include line {{ row.line }}
                </label>
              </template>
            </td>
          </template>
          <td v-else colspan="5">Line {{ row.line }}. {{ row.errors.join(' ') }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.invalid { background: var(--danger-soft); color: var(--danger); }
.warning { display: block; margin-top: .25rem; }
.duplicate-label { margin: 0 0 .25rem; font-weight: 700; }
</style>
