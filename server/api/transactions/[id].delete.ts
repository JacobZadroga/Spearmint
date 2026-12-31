import { deleteTransaction } from '#server/utils/repository'
import { parseId } from '#server/utils/validation'

export default defineEventHandler(async (event) => {
  const deleted = await deleteTransaction(parseId(getRouterParam(event, 'id')))
  if (!deleted) {
    throw createError({ statusCode: 404, statusMessage: 'Not found', message: 'Transaction not found.' })
  }
  event.node.res.statusCode = 204
  return null
})
