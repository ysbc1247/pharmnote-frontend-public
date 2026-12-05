import { api, type RequestContext } from '../api/client'
import type {
  ChangeAdminUserCentralInventoryCountRequest,
  ChangeSupplierCapabilityRequest,
  InventoryCountBatchResponse,
  InventoryCountProductResponse,
  InventoryCountRequest,
} from '../api/generated'
import type { AdminUser, Supplier } from '../api/types'

export type OpeningInventoryProduct = InventoryCountProductResponse

export type InventoryCountMode = 'opening' | 'cycle_count'

export interface InventoryCountHistoryFilters {
  locationType?: 'vehicle' | 'central_warehouse'
  stockLocationId?: string
  from?: string
  to?: string
  page?: number
  size?: number
}

export function listInventoryCountProducts(
  context: RequestContext,
  stockLocationId: string,
  mode: InventoryCountMode,
  supplierId?: string,
) {
  const params = new URLSearchParams({ mode })
  if (supplierId) params.set('supplierId', supplierId)
  return api.get<OpeningInventoryProduct[]>(
    `${countLocationPath(stockLocationId)}/count-products?${params.toString()}`,
    context,
  )
}

export function postInventoryCount(
  context: RequestContext,
  stockLocationId: string,
  input: InventoryCountRequest,
  exactUnitCosts?: string[],
) {
  if (exactUnitCosts) {
    if (exactUnitCosts.length !== input.confirmedLines?.length || exactUnitCosts.some(value => !/^\d+(\.\d{1,4})?$/.test(value))) throw new Error('Invalid exact inventory costs')
    const { confirmedLines, ...header } = input
    const serializedLines = confirmedLines!.map((line, index) => {
      const { unitCostSnapshot: _ignored, ...fields } = line
      const [whole, fraction] = exactUnitCosts[index].split('.')
      const decimal = `${BigInt(whole)}${fraction === undefined ? '' : `.${fraction}`}`
      return `${JSON.stringify(fields).slice(0, -1)},"unitCostSnapshot":${decimal}}`
    })
    return api.postJson<InventoryCountBatchResponse>(`${countLocationPath(stockLocationId)}/counts`, context,
      `${JSON.stringify(header).slice(0, -1)},"confirmedLines":[${serializedLines.join(',')}]}`)
  }
  return api.post<InventoryCountBatchResponse, InventoryCountRequest>(
    `${countLocationPath(stockLocationId)}/counts`,
    context,
    input,
  )
}

export function listInventoryCountHistory(
  context: RequestContext,
  filters: InventoryCountHistoryFilters = {},
) {
  const params = new URLSearchParams()
  if (filters.locationType) params.set('locationType', filters.locationType)
  if (filters.stockLocationId) params.set('stockLocationId', filters.stockLocationId)
  if (filters.from) params.set('from', filters.from)
  if (filters.to) params.set('to', filters.to)
  params.set('page', String(filters.page ?? 0))
  params.set('size', String(filters.size ?? 20))
  return api.get<InventoryCountBatchResponse[]>(
    `/api/inventory/count-history?${params.toString()}`,
    context,
  )
}

export function getInventoryCountBatch(
  context: RequestContext,
  batchId: string,
) {
  return api.get<InventoryCountBatchResponse>(
    `/api/inventory/count-history/${encodeURIComponent(batchId)}`,
    context,
  )
}

export function changeAdminUserCentralInventoryCountCapability(
  context: RequestContext,
  userId: string,
  input: ChangeAdminUserCentralInventoryCountRequest,
) {
  return api.put<AdminUser, ChangeAdminUserCentralInventoryCountRequest>(
    `/api/v1/admin/users/${encodeURIComponent(userId)}/central-inventory-count-capability`,
    context,
    input,
  )
}

export function changeSupplierWarehouseReceiptCapability(
  context: RequestContext,
  supplierId: string,
  input: ChangeSupplierCapabilityRequest,
) {
  return api.put<Supplier, ChangeSupplierCapabilityRequest>(
    `/api/v1/suppliers/${encodeURIComponent(supplierId)}/warehouse-receipt-capability`,
    context,
    input,
  )
}

function countLocationPath(stockLocationId: string) {
  return `/api/inventory/locations/${encodeURIComponent(stockLocationId)}`
}
