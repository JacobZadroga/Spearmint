import { findBalances } from '#server/utils/repository'

export default defineEventHandler(() => findBalances())
