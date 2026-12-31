export default defineEventHandler(() => ({
  status: 'ok',
  service: 'spearmint',
  timestamp: new Date().toISOString()
}))
