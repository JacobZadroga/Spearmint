import { createWealthPosition } from '#server/utils/wealth-repository'
import { wealthCreateSchema } from '#server/utils/wealth-validation'
import { parseRequest } from '#server/utils/validation'

export default defineEventHandler(async (event) => {
  const id = await createWealthPosition(parseRequest(wealthCreateSchema, await readBody(event)))
  event.node.res.statusCode = 201
  return { id }
})
