<script setup lang="ts">
const { messages, dismiss } = useToast()
</script>

<template>
  <div class="toast-region" aria-live="polite" aria-atomic="true">
    <button
      v-for="message in messages"
      :key="message.id"
      :class="['toast', `toast-${message.type}`]"
      type="button"
      @click="dismiss(message.id)"
    >
      <span aria-hidden="true">{{ message.type === 'success' ? '✓' : '!' }}</span>
      {{ message.message }}
    </button>
  </div>
</template>
