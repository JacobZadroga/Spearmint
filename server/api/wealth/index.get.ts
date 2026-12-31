import { getWealthOverview } from '#server/utils/wealth-repository'
import { wealthDateSchema } from '#server/utils/wealth-validation'
import { parseRequest } from '#server/utils/validation'

export default defineEventHandler(async (event) => {
  const asOf = parseRequest(wealthDateSchema, getQuery(event).asOf ?? new Date().toISOString().slice(0, 10))
  return getWealthOverview(asOf)
})
