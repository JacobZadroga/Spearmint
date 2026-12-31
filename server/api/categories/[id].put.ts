import { updateCategory } from '#server/utils/repository'
import { categorySchema, parseId, parseRequest } from '#server/utils/validation'

export default defineEventHandler(async (event) => {
  const id = parseId(getRouterParam(event, 'id'))
  const input = parseRequest(categorySchema, await readBody(event))
  const category = await updateCategory(id, input)
  if (!category) {
    throw createError({ statusCode: 404, statusMessage: 'Not found', message: 'Category not found.' })
  }
  return category
})
