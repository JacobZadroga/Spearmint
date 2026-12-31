import { saveWealthValuation } from '#server/utils/wealth-repository'
import { wealthValuationSchema } from '#server/utils/wealth-validation'
import { parseId, parseRequest } from '#server/utils/validation'

export default defineEventHandler(async (event) => {
  const id = parseId(getRouterParam(event, 'id'))
  const input = parseRequest(wealthValuationSchema, await readBody(event))
  if (!await saveWealthValuation(id, input)) throw createError({ statusCode: 404, statusMessage: 'Position not found' })
  return input
})
