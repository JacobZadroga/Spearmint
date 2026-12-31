import { getWealthPositionType, listWealthValuations } from '#server/utils/wealth-repository'
import { parseId } from '#server/utils/validation'

export default defineEventHandler(async (event) => {
  const id = parseId(getRouterParam(event, 'id'))
  if (!await getWealthPositionType(id)) throw createError({ statusCode: 404, statusMessage: 'Position not found' })
  return listWealthValuations(id)
})
