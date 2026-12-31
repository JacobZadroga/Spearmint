import { createBackupFilename, createDatabaseBackup } from '#server/utils/backups'

export default defineEventHandler(async (event) => {
  const filename = createBackupFilename()
  const contents = await createDatabaseBackup()
  setHeader(event, 'Content-Type', 'application/vnd.sqlite3')
  setHeader(event, 'Content-Disposition', `attachment; filename="${filename}"`)
  setHeader(event, 'Content-Length', contents.byteLength)
  return contents
})
