export const typeLabel = (type?: string) =>
  ({ sale: '판매', return: '반품', sale_return: '판매·반품', sample: '샘플' })[
    type ?? ''
  ] ?? '거래'

export function priceSourceLabel(type?: string) {
  return (
    {
      recent_actual_sale: '최근 실제 판매가',
      account_product_mapping: '거래처 판매가',
      account_price: '거래처 판매가',
      product_price: '기본 판매가',
      account_default: '거래처 판매가',
      default_sale_price: '기본 판매가',
      original_sale: '원거래 단가',
      sample: '샘플 무상',
      manual: '직접 입력',
    }[type ?? ''] ?? '유효 판매가격'
  )
}

export function formatManualMoney(value: number, precision = 0) {
  return new Intl.NumberFormat('ko-KR', { style: 'currency', currency: 'KRW', minimumFractionDigits: 0, maximumFractionDigits: precision }).format(value)
}
