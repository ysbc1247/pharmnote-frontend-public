import type { StockBalance } from '../api/types'
import { decimalUnits } from './inventoryDecimal'

export type BalanceFilters = { locationType: string; locationId: string; familyId: string; category: string; level: string; search: string; includeZero: boolean }
export const defaultBalanceFilters: BalanceFilters = { locationType: '', locationId: '', familyId: '', category: '', level: '', search: '', includeZero: true }
export function inventoryLocationLabel(type: string | null) {
  return ({ central_warehouse: '중앙창고', vehicle: '영업 차량', return_inspection: '반품 확인 대기', disposed: '폐기 보관' } as Record<string, string>)[type ?? ''] ?? '재고 위치'
}
export function inventoryLevel(quantity: number, locationType: string | null): string {
  if (locationType === 'return_inspection') return '반품 확인 대기'
  if (locationType === 'disposed') return '폐기 보관'
  if (quantity === 0) return '품절'
  if (quantity <= 10) return '부족'
  if (quantity <= 30) return '적정'
  return '여유'
}
export function filterBalances(rows: StockBalance[], filter: BalanceFilters) {
  const needle = filter.search.trim().toLocaleLowerCase('ko-KR')
  return rows.filter(row => (!filter.locationType || row.stockLocationType === filter.locationType)
    && (!filter.locationId || row.stockLocationId === filter.locationId)
    && (!filter.familyId || (filter.familyId === 'ungrouped' ? !row.productFamilyId : row.productFamilyId === filter.familyId))
    && (!filter.category || row.productCategory === filter.category)
    && (!filter.level || inventoryLevel(row.quantity, row.stockLocationType) === filter.level)
    && (filter.includeZero || row.quantity !== 0)
    && (!needle || [row.productName, row.variantName, row.productSpecification, row.productVariantName, row.productVariantSku].some(value => value?.toLocaleLowerCase('ko-KR').includes(needle))))
}
export function balanceValuation(row: StockBalance): bigint | null {
  if (row.averageUnitCost == null) return null
  const cost = decimalUnits(String(row.averageUnitCost))
  return cost == null ? null : cost * BigInt(row.quantity)
}
export function summarizeBalances(rows: StockBalance[]) {
  return {
    variants: new Set(rows.map(row => row.productVariantId)).size,
    locations: new Set(rows.map(row => row.stockLocationId)).size,
    outOfStock: rows.filter(row => inventoryLevel(row.quantity, row.stockLocationType) === '품절').length,
    lowStock: rows.filter(row => inventoryLevel(row.quantity, row.stockLocationType) === '부족').length,
    amount: rows.reduce((total, row) => total + (balanceValuation(row) ?? 0n), 0n),
    unknownCost: rows.filter(row => balanceValuation(row) == null).length,
  }
}
export function readBalanceFilters(key: string): BalanceFilters {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '{}')
    if (!saved || typeof saved !== 'object') return { ...defaultBalanceFilters }
    const record = saved as Record<string, unknown>
    const filter = { ...defaultBalanceFilters }
    for (const name of ['locationType', 'locationId', 'familyId', 'category', 'level', 'search'] as const) if (typeof record[name] === 'string') filter[name] = record[name]
    if (typeof record.includeZero === 'boolean') filter.includeZero = record.includeZero
    if (!['', 'central_warehouse', 'vehicle', 'return_inspection', 'disposed'].includes(filter.locationType)) filter.locationType = ''
    if (!['', '품절', '부족', '적정', '여유', '반품 확인 대기', '폐기 보관'].includes(filter.level)) filter.level = ''
    return filter
  } catch { return { ...defaultBalanceFilters } }
}
