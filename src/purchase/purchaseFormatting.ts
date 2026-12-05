export function purchaseReturnReasonLabel(code: string | null | undefined) {
  return ({ stock_unavailable: '요청 수량 부족 · 현장 재고 없음', product_unavailable: '제품 취급 중단 · 대체 필요', return_confirmation_required: '반품 제품·수량 확인 필요', request_confirmation: '요청 내용 확인 필요', other: '기타' } as Record<string, string>)[code ?? ''] ?? code ?? '사유 기록 없음'
}

export function formatPurchaseUnitPrice(value: number) {
  return new Intl.NumberFormat('ko-KR', { style: 'currency', currency: 'KRW', maximumFractionDigits: 4 }).format(value)
}

export function supplierPriceReasonLabel(code: string) {
  return ({ contract_price_change: '계약단가 변경', promotion_price: '행사·프로모션 단가', quantity_discount: '수량 할인', return_condition: '반품 상태 반영', other: '기타' } as Record<string, string>)[code] ?? code
}
