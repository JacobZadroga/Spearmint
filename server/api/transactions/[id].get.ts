import { findTransaction } from '#server/utils/repository'
import { parseId } from '#server/utils/validation'

export default defineEventHandler(async (event) => {
  const transaction = await findTransaction(parseId(getRouterParam(event, 'id')))
  if (!transaction) {
    throw createError({ statusCode: 404, statusMessage: 'Not found', message: 'Transaction not found.' })
  }
  return transaction
})
