import { z } from 'zod'
import { createTag } from '#server/utils/tag-repository'
import { parseRequest } from '#server/utils/validation'
const schema = z.object({ name: z.string().trim().min(1).max(100) })
export default defineEventHandler(async (event) => {
  const { name } = parseRequest(schema, await readBody(event))
  return createTag(name)
})
