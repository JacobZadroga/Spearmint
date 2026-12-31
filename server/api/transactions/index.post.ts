import { createTransaction } from '#server/utils/repository'
import { parseRequest, transactionCreateSchema } from '#server/utils/validation'

export default defineEventHandler(async (event) => {
  const input = parseRequest(transactionCreateSchema, await readBody(event))
  event.node.res.statusCode = 201
  return createTransaction(input)
})
