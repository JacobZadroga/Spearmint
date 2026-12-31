import { z } from 'zod'
import { getAllocationTags, replaceAllocationTags } from '#server/utils/tag-repository'
import { parseId, parseRequest } from '#server/utils/validation'
const schema = z.object({ tagIds: z.array(z.number().int().positive()).max(100) })
export default defineEventHandler(async (event) => {
  const id = parseId(getRouterParam(event, 'id'))
  const { tagIds } = parseRequest(schema, await readBody(event))
  const status = await replaceAllocationTags(id, tagIds)
  if (status === 'missing-allocation') throw createError({ statusCode: 404, statusMessage: 'Allocation not found' })
  if (status === 'missing-tag') throw createError({ statusCode: 400, statusMessage: 'Unknown tag' })
  return getAllocationTags(id)
})
