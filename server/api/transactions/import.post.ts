import { importTransactions } from '#server/utils/import-repository'
import { importSchema, parseRequest } from '#server/utils/validation'

export default defineEventHandler(async (event) => {
  const input = parseRequest(importSchema, await readBody(event))
  return importTransactions(input)
})
