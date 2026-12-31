export type Granularity = 'day' | 'week' | 'month'
export type ChartView = 'year' | 'month' | 'custom'

export function chartViewRange(view: 'year' | 'month', date: string) {
  const year = Number(date.slice(0, 4))
  const month = Number(date.slice(5, 7))
  const start = new Date(Date.UTC(year, month - (view === 'year' ? 12 : 1), 1))
  const end = view === 'year' ? date : new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10)
  return { startDate: start.toISOString().slice(0, 10), endDate: end, granularity: view === 'year' ? 'month' as const : 'day' as const }
}

export function calendarComparisonRange(view: 'year' | 'month', startDate: string, endDate: string) {
  if (view === 'month') {
    const date = new Date(`${startDate.slice(0, 7)}-01T00:00:00Z`)
    date.setUTCMonth(date.getUTCMonth() - 1)
    return chartViewRange('month', date.toISOString().slice(0, 10))
  }
  const priorYear = (date: string) => {
    const year = Number(date.slice(0, 4)) - 1
    const month = Number(date.slice(5, 7))
    const day = Math.min(Number(date.slice(8)), new Date(Date.UTC(year, month, 0)).getUTCDate())
    return `${year}-${date.slice(5, 7)}-${String(day).padStart(2, '0')}`
  }
  return { startDate: priorYear(startDate), endDate: priorYear(endDate), granularity: 'month' as const }
}

export function alignComparisonPoints(view: 'year' | 'month', points: TrendPoint[], comparison: TrendPoint[]): (TrendPoint | null)[] {
  const key = (point: TrendPoint) => view === 'month' ? point.startDate.slice(8, 10) : point.startDate.slice(5, 7)
  const lookup = new Map(comparison.map(point => [key(point), point]))
  return points.map(point => lookup.get(key(point)) ?? null)
}
export interface TrendFilters {
  startDate: string
  endDate: string
  granularity: Granularity
  accountIds: number[]
  categoryIds: number[]
  includeExcluded: boolean
}
export interface TrendPoint {
  startDate: string
  endDate: string
  income: number
  expenses: number
  net: number
  transactionCount: number
  categories: Record<string, number>
}
export interface TrendReport {
  points: TrendPoint[]
  categories: { id: number, name: string, current: number, previous: number }[]
  current: { income: number, expenses: number, net: number, transactionCount: number }
  previous: { income: number, expenses: number, net: number, transactionCount: number }
  previousRange: { startDate: string, endDate: string }
}
export function shiftDate(date: string, days: number): string {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}
export function previousRange(startDate: string, endDate: string) {
  const days = Math.round((Date.parse(endDate) - Date.parse(startDate)) / 86400000) + 1
  return { startDate: shiftDate(startDate, -days), endDate: shiftDate(startDate, -1) }
}
export function periodChange(current: number, previous: number) {
  return { absolute: Math.round((current - previous) * 100) / 100, percentage: previous === 0 ? null : (current - previous) / Math.abs(previous) * 100 }
}
