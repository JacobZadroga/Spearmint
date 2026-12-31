import { findCategories } from '#server/utils/repository'

export default defineEventHandler(() => findCategories())
