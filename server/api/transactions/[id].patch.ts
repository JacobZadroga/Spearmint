import { findTransaction, updateTransaction } from '#server/utils/repository'
import { parseId, parseRequest, transactionUpdateSchema } from '#server/utils/validation'

export default defineEventHandler(async (event) => {
  const id = parseId(getRouterParam(event, 'id'))
  const existing = await findTransaction(id)
  if (!existing) {
    throw createError({ statusCode: 404, statusMessage: 'Not found', message: 'Transaction not found.' })
  }

  const update = parseRequest(transactionUpdateSchema, await readBody(event))
  const transaction = await updateTransaction(id, update)
  return transaction!
})
