import { deleteAccount } from '#server/utils/repository'
import { parseId } from '#server/utils/validation'

export default defineEventHandler(async (event) => {
  const deleted = await deleteAccount(parseId(getRouterParam(event, 'id')))
  if (!deleted) {
    throw createError({ statusCode: 404, statusMessage: 'Not found', message: 'Account not found.' })
  }
  event.node.res.statusCode = 204
  return null
})
