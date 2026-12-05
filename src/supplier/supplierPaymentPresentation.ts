import type { SupplierPayment } from "../api/types"

export function savedPaymentBalance(value: number | null | undefined, advance = false) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(advance ? -value : value, 0) : null
}

export function paymentMethodLabel(code: string) {
  return ({ bank_transfer: '계좌이체', cash: '현금', card: '카드', other: '기타' } as Record<string, string>)[code] ?? '확인 필요'
}

export function paymentStatusLabel(payment: SupplierPayment) {
  if (payment.reversalOfSupplierPaymentId) return '수금 정정 기록'
  if (payment.status === 'reversed') return '관리자 정정됨'
  return payment.status === 'posted' ? '반영완료' : '상태 확인 필요'
}

export function paymentTimestamp(value: string | null | undefined, timezone: string) {
  if (!value || !Number.isFinite(Date.parse(value))) return '—'
  return new Intl.DateTimeFormat('ko-KR', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(value))
}

