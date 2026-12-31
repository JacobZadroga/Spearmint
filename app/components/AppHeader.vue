<script setup lang="ts">
const route = useRoute()
const isOpen = ref(false)

const items = [
  { to: '/', label: 'Home', icon: '⌂' },
  { to: '/transactions', label: 'Transactions', icon: '⌕' },
  { to: '/wealth', label: 'Wealth', icon: '◇' },
  { to: '/categorize', label: 'Categorize', icon: '✓' },
  { to: '/balances', label: 'Balances', icon: '$' },
  { to: '/trends', label: 'Trends', icon: '↗' },
  { to: '/monthly', label: 'Monthly', icon: '▥' },
  { to: '/import', label: 'Import', icon: '↥' },
  { to: '/admin', label: 'Admin', icon: '⊞' }
]

function isActive(path: string) {
  if (path === '/') return route.path === '/'
  if (path === '/transactions') return route.path.startsWith('/transactions') || route.path.startsWith('/transaction-detail/')
  return route.path === path || route.path.startsWith(path + '/')
}

watch(() => route.path, () => {
  isOpen.value = false
})
</script>

<template>
  <header class="site-header">
    <a class="skip-link" href="#main-content">Skip to content</a>
    <div class="header-inner">
      <NuxtLink class="brand" to="/" aria-label="Spearmint home">
        <span class="brand-mark" aria-hidden="true">S</span>
        <span>
          <strong>Spearmint</strong>
          <small>Personal finance</small>
        </span>
      </NuxtLink>

      <button
        class="nav-toggle"
        type="button"
        :aria-expanded="isOpen"
        aria-controls="primary-navigation"
        @click="isOpen = !isOpen"
      >
        <span aria-hidden="true">{{ isOpen ? '×' : '☰' }}</span>
        <span class="sr-only">Toggle navigation</span>
      </button>

      <nav id="primary-navigation" :class="['primary-nav', { open: isOpen }]" aria-label="Primary">
        <NuxtLink
          v-for="item in items"
          :key="item.to"
          :to="item.to"
          :class="['nav-link', { active: isActive(item.to) }]"
          :aria-current="isActive(item.to) ? 'page' : undefined"
        >
          <span class="nav-icon" aria-hidden="true">{{ item.icon }}</span>
          {{ item.label }}
        </NuxtLink>
      </nav>
    </div>
  </header>
</template>
