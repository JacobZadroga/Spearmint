<template>
  <div class="app-shell">
    <AppHeader />
    <main id="main-content" class="main-content">
      <slot />
    </main>
    <ToastHost />
  </div>
</template>
