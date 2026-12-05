import { api, type RequestContext } from './client'
import type { ManualSalesDraftRequest, ManualSalesTransactionDto, PostManualSalesRequest } from './generated'

export type ManualSalesInput = Omit<ManualSalesDraftRequest, 'idempotencyKey' | 'expectedVersion'>

export const manualSalesApi = {
  preview(context: RequestContext, body: ManualSalesInput) {
    return api.post<ManualSalesTransactionDto, ManualSalesInput>('/api/v1/admin/manual-sales-transactions/preview', context, body)
  },
  create(context: RequestContext, body: ManualSalesInput, idempotencyKey: string) {
    return api.post<ManualSalesTransactionDto, ManualSalesDraftRequest>('/api/v1/admin/manual-sales-transactions', context, { ...body, idempotencyKey })
  },
  update(context: RequestContext, id: string, body: ManualSalesInput, expectedVersion: number, idempotencyKey: string) {
    return api.put<ManualSalesTransactionDto, ManualSalesDraftRequest>(`/api/v1/admin/manual-sales-transactions/${id}`, context, { ...body, expectedVersion, idempotencyKey })
  },
  post(context: RequestContext, id: string, expectedVersion: number, idempotencyKey: string) {
    return api.post<ManualSalesTransactionDto, PostManualSalesRequest>(`/api/v1/admin/manual-sales-transactions/${id}/post`, context, { expectedVersion, idempotencyKey })
  },
}
