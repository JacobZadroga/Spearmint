<script setup lang="ts">
withDefaults(defineProps<{
  title: string
  message?: string
  tone?: 'neutral' | 'error'
}>(), {
  message: '',
  tone: 'neutral'
})
</script>

<template>
  <div :class="['state-panel', `state-${tone}`]" role="status">
    <span class="state-icon" aria-hidden="true">{{ tone === 'error' ? '!' : '◇' }}</span>
    <strong>{{ title }}</strong>
    <p v-if="message">{{ message }}</p>
    <slot />
  </div>
</template>
