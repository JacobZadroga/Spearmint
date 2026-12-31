import { useDatabase } from '#server/utils/db'
import { migrateDatabase } from '#server/utils/database-migrations'

export default defineNitroPlugin(async (nitroApp) => {
  const database = useDatabase()
  await migrateDatabase(database)
  nitroApp.hooks.hook('close', () => { database.close() })
})
