<script setup lang="ts">
import type { NuxtError } from '#app'

defineProps<{ error: NuxtError }>()

function goHome() {
  clearError({ redirect: '/' })
}
</script>

<template>
  <NuxtLayout>
    <main class="error-page">
      <span class="error-code">{{ error.statusCode }}</span>
      <h1>{{ error.statusCode === 404 ? 'That page has wandered off.' : 'Spearmint hit a snag.' }}</h1>
      <p>{{ error.message || 'The requested page could not be shown.' }}</p>
      <button class="button button-primary" type="button" @click="goHome">Return to search</button>
    </main>
  </NuxtLayout>
</template>

<style scoped>
.error-page { display: grid; min-height: 70vh; place-items: center; align-content: center; gap: .75rem; padding: 2rem; text-align: center; }
.error-code { color: var(--mint-600); font-size: .8rem; font-weight: 900; letter-spacing: .15em; }
h1 { margin: 0; font-size: clamp(2rem, 6vw, 4rem); letter-spacing: -.05em; }
p { max-width: 42ch; margin: 0 0 1rem; color: var(--muted); }
</style>
