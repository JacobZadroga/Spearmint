import { describe, expect, it } from 'vitest'
import { createBackupFilename } from '../server/utils/backups'

describe('database backup filenames', () => {
  it('creates a portable, timestamped dump filename', () => {
    const date = new Date('2026-08-04T23:59:58.123Z')
    expect(createBackupFilename(date)).toBe('spearmint-2026-08-04T23-59-58Z.sqlite')
  })
})
