import { listTags } from '#server/utils/tag-repository'
export default defineEventHandler(() => listTags())
