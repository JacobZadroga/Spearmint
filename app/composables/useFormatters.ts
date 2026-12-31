import { formatDate as formatDateValue } from '#shared/utils'

export function useFormatters() {
  const config = useRuntimeConfig()

  const currency = new Intl.NumberFormat(config.public.locale, {
    style: 'currency',
    currency: config.public.currency
  })

  return {
    formatCurrency: (amount: number) => currency.format(amount),
    formatDate: (date: string | Date) => formatDateValue(date, config.public.locale),
    amountClass: (amount: number) => amount > 0
      ? 'amount-positive'
      : amount < 0
        ? 'amount-negative'
        : 'amount-zero'
  }
}
