import type { Product, Supplier, ProductVariant } from '../../api/types'
import type { CreatePurchaseRequest } from '../../api/generated'

export interface WarehouseLine { key: string; mappingId: string; variantId: string; purchaseUnit: string; quantity: string; bonusOpen: boolean; bonusPackUnitId: string; bonusPackCount: string }
export interface WarehouseDraft { supplierId: string; locationId: string; purchaserUserId: string; transactionDate: string; note: string; lines: WarehouseLine[]; attempt?: { body: CreatePurchaseRequest; previewTotal: number } }
export function purchaseUnits(variant?: ProductVariant) { return (variant?.packUnits ?? []).filter(pack => pack.status === 'active' && pack.purchaseEnabled !== false) }
export function purchaseLineView(line: WarehouseLine, supplier: Supplier | undefined, products: Product[], date: string) {
  const mapping = supplier?.productMappings.find(item => item.id === line.mappingId && item.status === 'active')
  const product = products.find(item => item.id === mapping?.productId && item.status === 'active')
  const variant = product?.variants.find(item => item.id === line.variantId && item.status === 'active')
  const pack = purchaseUnits(variant).find(item => item.id === line.purchaseUnit)
  const prices = mapping?.prices.filter(price => price.status === 'active' && price.effectiveFrom <= date && (!price.effectiveTo || date <= price.effectiveTo)) ?? []
  const price = prices.length === 1 ? prices[0] : undefined
  const bonusPack = variant?.packUnits.find(item => item.id === line.bonusPackUnitId && item.status === 'active')
  const conversion = line.purchaseUnit === 'base' ? 1 : pack?.conversionQuantity ?? 0
  const quantity = Number(line.quantity)
  const baseQuantity = quantity * conversion
  const bonusQuantity = line.bonusPackUnitId ? Number(line.bonusPackCount) * (bonusPack?.conversionQuantity ?? 0) : 0
  let error: string | null = null
  if (!mapping || !variant) error = '사용할 수 없는 상품·규격입니다. 삭제 후 다시 선택해 주세요.'
  else if (!price) error = '입고일에 적용할 매입가격이 없습니다. 매입처 가격 이력을 확인해 주세요.'
  else if (!conversion) error = '사용할 수 있는 매입단위를 선택해 주세요.'
  else if (!/^\d+$/.test(line.quantity) || !Number.isSafeInteger(baseQuantity) || quantity < 1 || baseQuantity > 2147483647) error = '매입수량은 허용 범위의 양의 정수로 입력해 주세요.'
  else if (line.bonusPackUnitId && (!bonusPack || !/^\d+$/.test(line.bonusPackCount) || !Number.isSafeInteger(bonusQuantity) || Number(line.bonusPackCount) < 1 || baseQuantity + bonusQuantity > 2147483647)) error = '보너스 단위와 양의 정수 수량을 확인해 주세요.'
  const amount = price && Number.isFinite(baseQuantity) ? Math.round(baseQuantity * price.purchaseBaseUnitPrice) : null
  return { mapping, product, variant, pack, price, conversion, baseQuantity, bonusQuantity, bonusPack, amount, error }
}
export function purchaseRequestLine(line: WarehouseLine) {
  return { supplierProductMappingId: line.mappingId, productVariantId: line.variantId, packUnitId: line.purchaseUnit === 'base' ? null : line.purchaseUnit, packCount: line.purchaseUnit === 'base' ? null : Number(line.quantity), purchasedBaseQuantity: line.purchaseUnit === 'base' ? Number(line.quantity) : null, bonusPackUnitId: line.bonusPackUnitId || null, bonusPackCount: line.bonusPackUnitId ? Number(line.bonusPackCount) : null }
}
