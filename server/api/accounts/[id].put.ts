import { updateAccount } from '#server/utils/repository'
import { accountSchema, parseId, parseRequest } from '#server/utils/validation'

export default defineEventHandler(async (event) => {
  const id = parseId(getRouterParam(event, 'id'))
  const account = await updateAccount(id, parseRequest(accountSchema, await readBody(event)))
  if (!account) {
    throw createError({ statusCode: 404, statusMessage: 'Not found', message: 'Account not found.' })
  }
  return account
})
