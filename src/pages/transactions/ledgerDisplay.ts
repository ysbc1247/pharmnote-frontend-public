import { formatCurrency } from '../../shared/format'
const labels: Record<string, string> = { sale: '판매', sale_return: '판매·반품', return: '반품', payment: '수금', sample: '샘플', adjustment: '취소/조정', ledger: '잔액 조정', visit: '방문', courier: '택배', vehicle_courier: '차량 택배', manual: '수동', cash: '현금', bank_transfer: '계좌 이체', card: '카드', other: '기타', purchase: '매입', purchase_request: '발주 요청', direct: '직접 매입', warehouse_receipt: '창고 매입', car_receipt: '차량 매입', courier_direct: '택배 직송', posted: '확정', reversed: '취소됨', draft: '작성 중', cancelled: '취소' }
export const ledgerLabel = (value: string | null | undefined) => value ? labels[value] ?? value : '—'
export const money = (value: number | null | undefined) => value == null ? '—' : formatCurrency(value)
