export function formatCurrency(value: number, currency = 'KRW') {
  return new Intl.NumberFormat('ko-KR', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(value)
}

export function formatNumber(value: number) {
  return new Intl.NumberFormat('ko-KR').format(value)
}

export function formatRegistrationNumber(value: string | null | undefined) {
  if (value == null || value === '') return ''
  if (!/^\d{10}$/.test(value)) return value
  return `${value.slice(0, 3)}-${value.slice(3, 5)}-${value.slice(5)}`
}

export function formatDate(value: string | null | undefined) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('ko-KR', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(value))
}

export function formatDateTime(value: string | null | undefined) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('ko-KR', {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value))
}

export function shortId(value: string | null | undefined) {
  return value ? value.slice(0, 8) : '—'
}
