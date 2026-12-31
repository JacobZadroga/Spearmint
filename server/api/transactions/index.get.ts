import { findTransactions } from '#server/utils/repository'
import { parseRequest, transactionFiltersSchema } from '#server/utils/validation'

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const filters = Object.fromEntries(
    Object.entries({
      description: query.description,
      accountId: query.accountId,
      categoryId: query.categoryId,
      tagId: query.tagId,
      startDate: query.startDate,
      endDate: query.endDate
    }).filter(([, value]) => value !== undefined && value !== '')
  )
  return findTransactions(parseRequest(transactionFiltersSchema, filters))
})
