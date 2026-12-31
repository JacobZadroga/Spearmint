import { deleteCategory } from '#server/utils/repository'
import { parseId } from '#server/utils/validation'

export default defineEventHandler(async (event) => {
  const deleted = await deleteCategory(parseId(getRouterParam(event, 'id')))
  if (!deleted) {
    throw createError({ statusCode: 404, statusMessage: 'Not found', message: 'Category not found.' })
  }
  event.node.res.statusCode = 204
  return null
})
