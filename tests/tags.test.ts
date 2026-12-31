import { describe, expect, it } from 'vitest'
import { SpearmintDatabase, setDatabaseForTests } from '../server/utils/db'
import { migrateDatabase } from '../server/utils/database-migrations'
import { createTag, getAllocationTags, replaceAllocationTags } from '../server/utils/tag-repository'
import { findTransactions } from '../server/utils/repository'

describe('transaction tags', () => {
  it('assigns multiple tags to allocations and filters without duplicating amounts', async () => {
    const db = new SpearmintDatabase(':memory:')
    setDatabaseForTests(db)
    try {
      await migrateDatabase(db)
      db.exec("INSERT INTO account (id, name, type) VALUES (1, 'Checking', 'Checking'); INSERT INTO transactions (id, date, account_id) VALUES (1, '2026-01-01', 1); INSERT INTO transactiondetails (id, transaction_id, amount, category_id, description) VALUES (1, 1, -10000, 1, 'Hardware'), (2, 1, -20000, 1, 'Paint');")
      const property = await createTag('Rental', db)
      const project = await createTag('Renovation', db)
      expect(await createTag('rental', db)).toEqual(property)
      expect(await replaceAllocationTags(1, [property.id, project.id, project.id], db)).toBe('ok')
      expect(await replaceAllocationTags(2, [project.id], db)).toBe('ok')
      expect((await findTransactions({ tagId: property.id })).map(row => row.id)).toEqual([1])
      expect(await findTransactions({ tagId: project.id })).toHaveLength(2)
      expect(await replaceAllocationTags(1, [9999], db)).toBe('missing-tag')
      expect(await getAllocationTags(1, db)).toHaveLength(2)
      expect(await replaceAllocationTags(1, [], db)).toBe('ok')
      expect(await findTransactions({ tagId: property.id })).toHaveLength(0)
      db.exec('DELETE FROM transactiondetails WHERE id = 2')
      expect(await getAllocationTags(2, db)).toEqual([])
    } finally { setDatabaseForTests(undefined); db.close() }
  })
})
