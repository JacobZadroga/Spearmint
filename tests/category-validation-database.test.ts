import { describe, expect, it } from 'vitest'
import { SpearmintDatabase, setDatabaseForTests } from '../server/utils/db'
import { migrateDatabase } from '../server/utils/database-migrations'
import { deleteCategory, findCategories, updateCategory } from '../server/utils/repository'

describe('required Uncategorized category', () => {
  it('cannot be renamed or deleted and can still be updated', async () => {
    const database = new SpearmintDatabase(':memory:')
    try {
      setDatabaseForTests(database)
      await migrateDatabase(database)
      const category = (await findCategories()).find(item => item.name === 'Uncategorized')!
      await expect(updateCategory(category.id, { ...category, name: 'Miscellaneous' })).rejects.toMatchObject({ statusCode: 409 })
      await expect(updateCategory(category.id, { ...category, name: 'UNCATEGORIZED' })).rejects.toMatchObject({ statusCode: 409 })
      await expect(deleteCategory(category.id)).rejects.toMatchObject({ statusCode: 409 })
      await expect(updateCategory(category.id, { ...category, excludeFromCashFlow: true })).resolves.toMatchObject({
        name: 'Uncategorized',
        excludeFromCashFlow: true
      })
    } finally {
      setDatabaseForTests()
      database.close()
    }
  })
})
