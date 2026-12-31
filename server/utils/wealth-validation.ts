import { z } from 'zod'
import { WEALTH_TYPES } from '#shared/wealth'

export const wealthDateSchema = z.iso.date()
export const wealthPositionSchema = z.object({
  name: z.string().trim().min(1).max(255),
  type: z.enum(WEALTH_TYPES),
  notes: z.string().trim().max(2000).default('')
})
export const wealthValuationSchema = z.object({
  date: wealthDateSchema,
  valueCents: z.number().int().min(0).max(999_999_999_999)
})
export const wealthCreateSchema = wealthPositionSchema.extend(wealthValuationSchema.shape)
