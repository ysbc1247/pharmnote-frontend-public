import type { CourierRequest } from '../api/types'

export function courierPriceReviewRequired(request: CourierRequest) {
  return ['requested', 'in_review', 'revision_requested'].includes(request.status)
    && (request.priceProvenanceRefreshRequired === true
      || request.lines.some((line) => line.priceProvenanceRefreshRequired === true))
}

export function formatCourierUnitPrice(value: number) {
  return new Intl.NumberFormat('ko-KR', { style: 'currency', currency: 'KRW', maximumFractionDigits: 4 }).format(value)
}

// Prices have four decimal places; round each positive line once as the server does.
export function courierLineAmount(quantity: number, unitPrice: number) {
  const [whole, fraction = ''] = unitPrice.toFixed(4).split('.')
  const scaledPrice = BigInt(whole) * 10_000n + BigInt(fraction)
  return Number((BigInt(quantity) * scaledPrice + 5_000n) / 10_000n)
}
