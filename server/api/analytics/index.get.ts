import { spendingTrends } from '#server/utils/analytics'
import { parseRequest, trendFiltersSchema } from '#server/utils/validation'
export default defineEventHandler(event => spendingTrends(parseRequest(trendFiltersSchema, getQuery(event))))
