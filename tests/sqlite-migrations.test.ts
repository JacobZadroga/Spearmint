import { describe, expect, it } from 'vitest'
import { SpearmintDatabase } from '../server/utils/db'
import { migrateDatabase } from '../server/utils/database-migrations'

describe('SQLite migrations', () => {
  it('seeds categories only for a new empty database', async () => {
    const empty = new SpearmintDatabase(':memory:')
    await migrateDatabase(empty)
    expect((await empty.query<{ count: number }>('SELECT count(*) AS count FROM category')).rows[0]?.count).toBe(12)
    empty.close()

    const populated = new SpearmintDatabase(':memory:')
    populated.exec('CREATE TABLE category (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE); INSERT INTO category (name) VALUES (\'Legacy category\');')
    await migrateDatabase(populated)
    expect((await populated.query<{ name: string }>('SELECT name FROM category ORDER BY id')).rows).toEqual([{ name: 'Legacy category' }])
    populated.close()
  })
})
