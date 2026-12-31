import { undoImport } from '#server/utils/import-repository'
import { parseId } from '#server/utils/validation'

export default defineEventHandler(event => undoImport(parseId(getRouterParam(event, 'id'))))
