import { backup } from 'node:sqlite'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { useDatabase } from './db'

export function createBackupFilename(date = new Date()): string {
  const timestamp = date.toISOString().replace(/\.\d{3}Z$/, 'Z').replaceAll(':', '-')
  return `spearmint-${timestamp}.sqlite`
}

export async function createDatabaseBackup(): Promise<Buffer> {
  const temporaryDirectory = await mkdtemp(join(tmpdir(), 'spearmint-backup-'))
  const destination = join(temporaryDirectory, 'spearmint.sqlite')
  try {
    await backup(useDatabase().sqlite, destination)
    return await readFile(destination)
  } catch (error) {
    throw createError({
      statusCode: 500,
      statusMessage: 'Backup failed',
      message: `SQLite could not create the backup. ${error instanceof Error ? error.message : ''}`.trim()
    })
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true })
  }
}
