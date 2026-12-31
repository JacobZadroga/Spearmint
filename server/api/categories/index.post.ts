import { createCategory } from '#server/utils/repository'
import { categorySchema, parseRequest } from '#server/utils/validation'

export default defineEventHandler(async (event) => {
  const input = parseRequest(categorySchema, await readBody(event))
  const category = await createCategory(input)
  event.node.res.statusCode = 201
  return category
})
