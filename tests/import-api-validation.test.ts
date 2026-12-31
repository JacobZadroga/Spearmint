import { afterEach, describe, expect, it, vi } from 'vitest'
import { SpearmintDatabase, setDatabaseForTests } from '../server/utils/db'
import { migrateDatabase } from '../server/utils/database-migrations'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('CSV import API validation', () => {
  it('rejects an entire request when one transaction has an invalid amount', async () => {
    const database = new SpearmintDatabase(':memory:')
    try {
      setDatabaseForTests(database)
      await migrateDatabase(database)
      database.exec("INSERT INTO account (name, type) VALUES ('Checking', 'Checking')")
      const valid = { date: '2026-02-28', description: 'Coffee', amount: -5.25 }
      const readBody = vi.fn()
        .mockResolvedValueOnce({ accountId: 1, transactions: [valid, { ...valid, amount: 0 }] })
        .mockResolvedValueOnce({ accountId: 1, transactions: [valid] })
      vi.stubGlobal('defineEventHandler', (handler: unknown) => handler)
      vi.stubGlobal('readBody', readBody)
      vi.stubGlobal('createError', (details: { message: string }) => Object.assign(new Error(details.message), details))
      const { default: importHandler } = await import('../server/api/transactions/import.post')
      const event = {} as Parameters<typeof importHandler>[0]

      await expect(importHandler(event)).rejects.toMatchObject({ statusCode: 400 })
      expect((await database.query('SELECT id FROM transactions')).rows).toEqual([])
      await expect(importHandler(event)).resolves.toMatchObject({ imported: 1 })
      expect((await database.query('SELECT id FROM transactions')).rows).toHaveLength(1)
    } finally {
      setDatabaseForTests()
      database.close()
    }
  })
})
