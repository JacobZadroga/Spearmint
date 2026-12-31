import { createAccount } from '#server/utils/repository'
import { accountSchema, parseRequest } from '#server/utils/validation'

export default defineEventHandler(async (event) => {
  const account = await createAccount(parseRequest(accountSchema, await readBody(event)))
  event.node.res.statusCode = 201
  return account
})
