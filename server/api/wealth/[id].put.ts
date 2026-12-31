import { getWealthPositionType, updateWealthPosition } from '#server/utils/wealth-repository'
import { wealthPositionSchema } from '#server/utils/wealth-validation'
import { parseId, parseRequest } from '#server/utils/validation'

export default defineEventHandler(async (event) => {
  const id = parseId(getRouterParam(event, 'id'))
  const input = parseRequest(wealthPositionSchema, await readBody(event))
  const type = await getWealthPositionType(id)
  if (!type) throw createError({ statusCode: 404, statusMessage: 'Position not found' })
  if (input.type !== type) throw createError({ statusCode: 400, statusMessage: 'Position type cannot be changed' })
  if (!await updateWealthPosition(id, input)) throw createError({ statusCode: 404, statusMessage: 'Position not found' })
  return { id }
})
