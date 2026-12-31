export function amountToCents(amount: number): number {
  return Math.round(amount * 100)
}

export function splitTotal(amounts: number[]): number {
  return amounts.reduce((total, amount) => total + amountToCents(amount), 0) / 100
}

export function splitAmountsError(total: number, amounts: number[]): string | null {
  if (!amounts.length) return 'Add at least one allocation.'
  if (!Number.isFinite(total) || amountToCents(total) === 0) return 'A zero-value transaction cannot be split.'
  if (amounts.some(amount => !Number.isFinite(amount) || amount === 0)) return 'Every allocation needs a non-zero amount.'
  if (amounts.some(amount => Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001)) {
    return 'Allocation amounts can use at most two decimal places.'
  }

  const totalCents = amountToCents(total)
  const allocatedCents = amounts.reduce((sum, amount) => sum + amountToCents(amount), 0)
  if (allocatedCents !== totalCents) {
    return `Allocation amounts must add up to ${total.toFixed(2)}.`
  }

  const direction = Math.sign(totalCents)
  if (amounts.some(amount => Math.sign(amountToCents(amount)) !== direction)) {
    return 'Every allocation must have the same positive or negative direction as the transaction total.'
  }
  return null
}
