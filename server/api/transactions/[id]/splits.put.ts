import { saveTransactionSplits } from '#server/utils/repository'
import { parseId, parseRequest, transactionSplitsSchema } from '#server/utils/validation'

export default defineEventHandler(async (event) => {
  const id = parseId(getRouterParam(event, 'id'))
  const input = parseRequest(transactionSplitsSchema, await readBody(event))
  return saveTransactionSplits(id, input.parts)
})
