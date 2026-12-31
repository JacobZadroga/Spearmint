import { findTransactionSplits } from '#server/utils/repository'
import { parseId } from '#server/utils/validation'

export default defineEventHandler(async (event) => {
  const splits = await findTransactionSplits(parseId(getRouterParam(event, 'id')))
  if (!splits) {
    throw createError({ statusCode: 404, statusMessage: 'Not found', message: 'Transaction not found.' })
  }
  return splits
})
