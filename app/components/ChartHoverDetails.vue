<script setup lang="ts">
import type { TrendPoint } from '#shared/trends'
defineProps<{ point: TrendPoint | null, label: string, comparison?: TrendPoint | null, comparisonTitle?: string, showComparison?: boolean }>()
const { formatCurrency } = useFormatters()
</script>

<template>
  <div class="hover-details" aria-live="polite">
    <template v-if="point">
      <strong>{{ label }}</strong>
      <span>Income: {{ formatCurrency(point.income) }}</span>
      <span>Spending: {{ formatCurrency(point.expenses) }}</span>
      <span>Net: {{ formatCurrency(point.net) }}</span>
      <template v-if="showComparison">
        <template v-if="comparison">
          <strong>{{ comparisonTitle }}: {{ comparison.startDate }}{{ comparison.startDate !== comparison.endDate ? ` through ${comparison.endDate}` : '' }}</strong>
          <span>Income: {{ formatCurrency(comparison.income) }}</span>
          <span>Spending: {{ formatCurrency(comparison.expenses) }}</span>
          <span>Net: {{ formatCurrency(comparison.net) }}</span>
        </template>
        <strong v-else>{{ comparisonTitle }}: no matching day.</strong>
      </template>
    </template>
    <span v-else>Hover or focus a chart interval to see income, spending, and net.</span>
  </div>
</template>

<style scoped>
.hover-details { display: flex; flex-wrap: wrap; gap: .5rem 1rem; min-height: 3.5rem; align-items: center; padding: .75rem; background: var(--mint-50); border-radius: .5rem; font-size: .85rem; }
.hover-details strong { flex-basis: 100%; }
</style>
