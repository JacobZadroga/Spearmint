import { previewImport } from '#server/utils/import-repository'
import { importSchema, parseRequest } from '#server/utils/validation'

export default defineEventHandler(async (event) => {
  return previewImport(parseRequest(importSchema, await readBody(event)))
})
