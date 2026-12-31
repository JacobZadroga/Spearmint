import { findTransactions } from '#server/utils/repository'
import { parseRequest, trendFiltersSchema } from '#server/utils/validation'
import { z } from 'zod'
export default defineEventHandler(event => {
  const query = getQuery(event)
  const filters = parseRequest(trendFiltersSchema, query)
  const direction = parseRequest(z.enum(['income', 'expense']).optional(), query.direction)
  return findTransactions({ startDate: filters.startDate, endDate: filters.endDate }, { ...filters, direction })
})
