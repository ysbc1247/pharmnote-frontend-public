export type RequestPeriod = '7' | '30' | '90' | 'all'

export function requestPeriod(value: string | null, fallback: RequestPeriod): RequestPeriod {
  return value === '7' || value === '30' || value === '90' || value === 'all' ? value : fallback
}

export function businessDate(value: string | Date, timeZone: string) {
  const date = value instanceof Date ? value : new Date(value)
  if (!Number.isFinite(date.getTime())) return null
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date)
}

export function inRequestPeriod(value: string | null | undefined, period: RequestPeriod, timeZone: string, now = new Date()) {
  if (period === 'all') return true
  if (!value) return false
  const day = businessDate(value, timeZone)
  const today = businessDate(now, timeZone)!
  const start = new Date(`${today}T12:00:00Z`)
  start.setUTCDate(start.getUTCDate() - Number(period) + 1)
  return Boolean(day && day >= start.toISOString().slice(0, 10) && day <= today)
}
