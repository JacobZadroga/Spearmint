import { z } from 'zod'
import { ACCOUNT_TYPES } from '#shared/types'
import { isCalendarDate, transactionAmountError } from '#shared/transaction-validation'

const positiveId = z.coerce.number().int().positive()
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date in YYYY-MM-DD format.')
  .refine(isCalendarDate, 'Use a valid calendar date.')
const transactionAmount = z.number().superRefine((amount, ctx) => {
  const message = transactionAmountError(amount)
  if (message) ctx.addIssue({ code: 'custom', message })
})

export const transactionFiltersSchema = z.object({
  description: z.string().trim().min(1).max(200).optional(),
  accountId: positiveId.optional(),
  categoryId: positiveId.optional(),
  tagId: positiveId.optional(),
  startDate: dateOnly.optional(),
  endDate: dateOnly.optional()
}).refine(value => !value.startDate || !value.endDate || value.startDate <= value.endDate, 'Start date must be on or before end date.')

const idList = z.preprocess(value => typeof value === 'string' ? value.split(',').filter(Boolean) : value ?? [], z.array(positiveId).max(100))
export const trendFiltersSchema = z.object({
  startDate: dateOnly,
  endDate: dateOnly,
  granularity: z.enum(['day', 'week', 'month']).default('month'),
  accountIds: idList,
  categoryIds: idList,
  includeExcluded: z.preprocess(value => value === undefined ? false : value === 'true' ? true : value === 'false' ? false : value, z.boolean())
}).refine(value => value.startDate <= value.endDate, 'Start date must be on or before end date.')
  .refine(value => (Date.parse(value.endDate) - Date.parse(value.startDate)) / 86400000 <= 3660, 'Choose a range of at most ten years.')

export const transactionUpdateSchema = z.object({
  date: dateOnly.optional(),
  accountId: positiveId.optional(),
  amount: transactionAmount.optional(),
  description: z.string().trim().max(1000).optional(),
  categoryId: positiveId.optional()
}).refine(value => Object.values(value).some(item => item !== undefined), {
  message: 'Provide at least one transaction field to update.'
})

export const transactionCreateSchema = z.object({
  date: dateOnly,
  accountId: positiveId,
  amount: transactionAmount,
  description: z.string().trim().max(1000).default(''),
  categoryId: positiveId
})

export const transactionSplitsSchema = z.object({
  parts: z.array(z.object({
    id: positiveId.optional(),
    amount: transactionAmount,
    description: z.string().trim().max(1000).default(''),
    categoryId: positiveId
  })).min(1, 'Add at least one allocation.').max(50, 'A transaction can have at most 50 allocations.')
})

export const accountSchema = z.object({
  name: z.string().trim().min(1, 'Account name is required.').max(255),
  type: z.enum(ACCOUNT_TYPES)
})

export const categorySchema = z.object({
  name: z.string().trim().min(1, 'Category name is required.').max(255),
  excludeFromCashFlow: z.boolean().default(false)
})

export const adminQuerySchema = z.object({
  sql: z.string().trim().min(1, 'Enter a SQL query.').max(100_000, 'The SQL query is too long.'),
  allowWrite: z.boolean().default(false)
})

export const importSchema = z.object({
  accountId: positiveId,
  filename: z.string().trim().min(1).max(255).optional(),
  sourceRowCount: z.number().int().min(1).optional(),
  requestId: z.uuid().optional(),
  transactions: z.array(z.object({
    date: dateOnly,
    amount: transactionAmount,
    description: z.string().trim().max(1000).default(''),
    categoryId: positiveId.optional(),
    allowDuplicate: z.boolean().optional()
  })).min(1, 'Add at least one transaction.').max(5000, 'Import at most 5,000 transactions at a time.')
}).refine(input => input.sourceRowCount === undefined || input.sourceRowCount >= input.transactions.length, {
  path: ['sourceRowCount'],
  message: 'The source row count cannot be less than the submitted transaction count.'
})

export function parseId(value: string | undefined): number {
  const result = positiveId.safeParse(value)
  if (!result.success) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid ID', message: 'ID must be a positive integer.' })
  }
  return result.data
}

export function parseRequest<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value)
  if (!result.success) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Validation failed',
      message: result.error.issues[0]?.message ?? 'The request is invalid.',
      data: result.error.flatten()
    })
  }
  return result.data
}
