export const ASSET_TYPES = ['Real estate', 'Vehicle', 'Investment', 'Cash', 'Other asset'] as const
export const LIABILITY_TYPES = ['Mortgage', 'Auto loan', 'Student loan', 'Credit card', 'Personal loan', 'Other liability'] as const
export const WEALTH_TYPES = [...ASSET_TYPES, ...LIABILITY_TYPES] as const
export type WealthType = typeof WEALTH_TYPES[number]
export type WealthKind = 'asset' | 'liability'

export function wealthKind(type: WealthType): WealthKind {
  return (ASSET_TYPES as readonly string[]).includes(type) ? 'asset' : 'liability'
}

export interface WealthPosition {
  id: number
  name: string
  type: WealthType
  kind: WealthKind
  notes: string
  valueCents: number | null
  valuedOn: string | null
}

export interface WealthValuation {
  date: string
  valueCents: number
}

export interface WealthOverview {
  asOf: string
  positions: WealthPosition[]
  assetsCents: number
  liabilitiesCents: number
  netWorthCents: number
  unvaluedCount: number
}

export interface WealthPositionInput {
  name: string
  type: WealthType
  notes: string
}

export interface WealthCreateInput extends WealthPositionInput, WealthValuation {}
