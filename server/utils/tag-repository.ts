import type { Tag } from '#shared/types'
import { useDatabase, type SpearmintDatabase } from './db'

export async function listTags(db: SpearmintDatabase = useDatabase()): Promise<Tag[]> {
  return (await db.query<Tag>('SELECT id, name FROM tags ORDER BY name COLLATE NOCASE, id')).rows
}

export async function createTag(name: string, db: SpearmintDatabase = useDatabase()): Promise<Tag> {
  const result = await db.query<Tag>('INSERT INTO tags (name) VALUES ($1) ON CONFLICT(name) DO UPDATE SET name = tags.name RETURNING id, name', [name.trim()])
  return result.rows[0]!
}

export async function replaceAllocationTags(id: number, tagIds: number[], db: SpearmintDatabase = useDatabase()): Promise<'ok' | 'missing-allocation' | 'missing-tag'> {
  const client = await db.connect()
  try {
    await client.query('BEGIN IMMEDIATE')
    if (!(await client.query('SELECT id FROM transactiondetails WHERE id = $1', [id])).rows.length) {
      await client.query('ROLLBACK')
      return 'missing-allocation'
    }
    for (const tagId of new Set(tagIds)) {
      if (!(await client.query('SELECT id FROM tags WHERE id = $1', [tagId])).rows.length) {
        await client.query('ROLLBACK')
        return 'missing-tag'
      }
    }
    await client.query('DELETE FROM transaction_tags WHERE detail_id = $1', [id])
    for (const tagId of new Set(tagIds)) {
      await client.query('INSERT INTO transaction_tags (detail_id, tag_id) VALUES ($1, $2)', [id, tagId])
    }
    await client.query('COMMIT')
    return 'ok'
  } catch (error) {
    try { await client.query('ROLLBACK') } catch { /* Preserve original error. */ }
    throw error
  } finally { client.release() }
}

export async function getAllocationTags(id: number, db: SpearmintDatabase = useDatabase()): Promise<Tag[]> {
  return (await db.query<Tag>('SELECT t.id, t.name FROM tags t JOIN transaction_tags tt ON tt.tag_id = t.id WHERE tt.detail_id = $1 ORDER BY t.name COLLATE NOCASE', [id])).rows
}
