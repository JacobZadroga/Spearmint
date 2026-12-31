import { findAccounts } from '#server/utils/repository'

export default defineEventHandler(() => findAccounts())
