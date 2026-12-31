export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function transactionAmountError(amount: number): string | null {
  if (!Number.isFinite(amount)) return 'Enter a valid amount.'
  if (amount === 0) return 'Amount must not be zero.'
  if (Math.abs(amount) > 9_999_999_999.99) return 'Amount is too large.'
  if (Math.round(amount * 100) / 100 !== amount) return 'Use no more than two decimal places.'
  return null
}
