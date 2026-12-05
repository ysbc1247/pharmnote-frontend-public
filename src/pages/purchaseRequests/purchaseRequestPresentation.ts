import type {
  PurchaseRequest,
  PurchaseRequestLine,
  PurchaseRequestStatus,
} from '../../api/types'

export const purchaseRequestStatusLabels: Record<PurchaseRequestStatus, string> = {
  draft: '작성 중',
  submitted: '확인 대기',
  supplier_reviewing: '검토 중',
  returned: '반려',
  completed: '출고 완료',
}

export const priceAdjustmentReasons = [
  ['contract_price_change', '계약 단가 변경'],
  ['promotion_price', '프로모션 단가'],
  ['quantity_discount', '수량 할인'],
  ['return_exchange_adjustment', '반품·교환 조정'],
  ['other', '기타'],
] as const

export const returnReasons = [
  ['stock_shortage', '재고 부족'],
  ['quantity_shortage', '요청 수량 조정 필요'],
  ['product_unavailable', '취급 불가 상품'],
  ['delivery_schedule', '출고 일정 협의 필요'],
  ['other', '기타'],
] as const

export function todayInTenantTimeZone(timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const value = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${value.year}-${value.month}-${value.day}`
}

export function packQuantityLabel(
  enteredQuantity: number,
  packUnitName: string | null,
  baseQuantity: number,
  baseUnitCode: string,
) {
  const packName = packUnitName ?? '포장'
  return `${enteredQuantity.toLocaleString('ko-KR')} ${packName} · ${baseQuantity.toLocaleString('ko-KR')} ${baseUnitCode}`
}

type PurchaseRequestSummarySource = Pick<
  PurchaseRequest,
  | 'confirmedTotalAmount'
  | 'netVehicleStockChangeBaseQuantity'
  | 'requestedGrossPurchaseAmount'
  | 'requestedReturnAmount'
  | 'requestedTotalAmount'
  | 'supplierFinalGrossPurchaseAmount'
  | 'supplierFinalReturnAmount'
> & {
  lines: Array<Pick<PurchaseRequestLine, 'chargeableBaseQuantity' | 'lineAction'>>
}

export function purchaseRequestSummary(request: PurchaseRequestSummarySource) {
  const purchaseLines = request.lines.filter((line) => line.lineAction === 'purchase')
  const returnLines = request.lines.filter((line) => line.lineAction === 'return')
  return {
    grossPurchaseAmount:
      request.supplierFinalGrossPurchaseAmount ?? request.requestedGrossPurchaseAmount,
    netPurchaseAmount: request.confirmedTotalAmount ?? request.requestedTotalAmount,
    netVehicleStockChangeBaseQuantity: request.netVehicleStockChangeBaseQuantity,
    purchaseBaseQuantity: purchaseLines.reduce(
      (total, line) => total + line.chargeableBaseQuantity,
      0,
    ),
    purchaseItemCount: purchaseLines.length,
    returnAmount: request.supplierFinalReturnAmount ?? request.requestedReturnAmount,
    returnBaseQuantity: returnLines.reduce(
      (total, line) => total + line.chargeableBaseQuantity,
      0,
    ),
    returnItemCount: returnLines.length,
    totalItemCount: request.lines.length,
  }
}

export function returnLineReasonLabel(code: string | null) {
  if (code === 'damaged') return '파손'
  if (code === 'expired') return '유효기간'
  if (code === 'exchange') return '교환'
  if (code === 'overstock' || code === 'EXCESS_STOCK') return '과재고'
  return code ? code.replaceAll('_', ' ') : '반품사유 미등록'
}
