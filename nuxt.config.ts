export default defineNuxtConfig({
  compatibilityDate: '2026-08-04',
  devtools: { enabled: true },
  modules: ['@nuxt/eslint'],
  css: ['~/assets/css/main.css'],
  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      titleTemplate: '%s · Spearmint',
      meta: [
        { name: 'description', content: 'A private, full-stack personal finance workspace.' },
        { name: 'theme-color', content: '#0f766e' }
      ]
    }
  },
  runtimeConfig: {
    databasePath: './data/spearmint.sqlite',
    adminQueryKey: '',
    mcpBearerToken: '',
    public: {
      currency: 'USD',
      locale: 'en-US'
    }
  },
  typescript: {
    strict: true,
    typeCheck: true
  },
  nitro: { experimental: { openAPI: true } }
})
