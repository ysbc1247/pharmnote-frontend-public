import { api, type RequestContext } from '../api/client'
import type {
  AdjustPurchaseRequestPriceInput,
  CreatePurchaseRequestDraftInput,
  PrintPurchaseStatementInput,
  PurchaseRequest,
  PurchaseRequestActionInput,
  PurchaseRequestStatus,
  PurchaseStatement,
  ReturnPurchaseRequestInput,
  SavePurchaseRequestDraftInput,
  SupplierPayableAccount,
  SupplierPayableLedgerEntry,
} from '../api/types'

export function listPurchaseRequests(
  context: RequestContext,
  options: {
    statuses?: PurchaseRequestStatus[]
    page?: number
    size?: number
  } = {},
) {
  const params = new URLSearchParams()
  options.statuses?.forEach((status) => params.append('status', status))
  params.set('page', String(options.page ?? 0))
  params.set('size', String(options.size ?? 100))
  return api.get<PurchaseRequest[]>(
    `/api/v1/purchase-requests?${params.toString()}`,
    context,
  )
}

export function getPurchaseRequest(context: RequestContext, requestId: string) {
  return api.get<PurchaseRequest>(purchaseRequestPath(requestId), context)
}

export function createPurchaseRequestDraft(
  context: RequestContext,
  input: CreatePurchaseRequestDraftInput,
) {
  return api.post<PurchaseRequest, CreatePurchaseRequestDraftInput>(
    '/api/v1/purchase-requests',
    context,
    input,
  )
}

export function savePurchaseRequestDraft(
  context: RequestContext,
  requestId: string,
  input: SavePurchaseRequestDraftInput,
) {
  return api.put<PurchaseRequest, SavePurchaseRequestDraftInput>(
    purchaseRequestPath(requestId),
    context,
    input,
  )
}

export function submitPurchaseRequest(
  context: RequestContext,
  requestId: string,
  input: PurchaseRequestActionInput,
) {
  return postAction(context, requestId, 'submission', input)
}

export function withdrawPurchaseRequest(
  context: RequestContext,
  requestId: string,
  input: PurchaseRequestActionInput,
) {
  return postAction(context, requestId, 'withdrawal', input)
}

export function reopenPurchaseRequestDraft(
  context: RequestContext,
  requestId: string,
  input: PurchaseRequestActionInput,
) {
  return postAction(context, requestId, 'draft-reopen', input)
}

export function startPurchaseRequestSupplierReview(
  context: RequestContext,
  requestId: string,
  input: PurchaseRequestActionInput,
) {
  return postAction(context, requestId, 'supplier-review', input)
}

export function returnPurchaseRequest(
  context: RequestContext,
  requestId: string,
  input: ReturnPurchaseRequestInput,
) {
  return api.post<PurchaseRequest, ReturnPurchaseRequestInput>(
    `${purchaseRequestPath(requestId)}/return`,
    context,
    input,
  )
}

export function adjustPurchaseRequestPrice(
  context: RequestContext,
  requestId: string,
  input: AdjustPurchaseRequestPriceInput,
) {
  return api.post<PurchaseRequest, AdjustPurchaseRequestPriceInput>(
    `${purchaseRequestPath(requestId)}/price-adjustments`,
    context,
    input,
  )
}

export function completePurchaseRequestShipment(
  context: RequestContext,
  requestId: string,
  input: PurchaseRequestActionInput,
) {
  return postAction(context, requestId, 'shipment-completion', input)
}

export function getPurchaseStatement(
  context: RequestContext,
  requestId: string,
) {
  return api.get<PurchaseStatement>(
    `${purchaseRequestPath(requestId)}/statement`,
    context,
  )
}

export function printPurchaseStatement(
  context: RequestContext,
  requestId: string,
  input: PrintPurchaseStatementInput,
) {
  return api.post<PurchaseStatement, PrintPurchaseStatementInput>(
    `${purchaseRequestPath(requestId)}/statement-prints`,
    context,
    input,
  )
}

export function listSupplierPayables(
  context: RequestContext,
  page = 0,
  size = 100,
) {
  return api.get<SupplierPayableAccount[]>(
    `/api/v1/supplier-payables?page=${page}&size=${size}`,
    context,
  )
}

export function listSupplierPayableLedger(
  context: RequestContext,
  payableAccountId: string,
  page = 0,
  size = 100,
) {
  return api.get<SupplierPayableLedgerEntry[]>(
    `/api/v1/supplier-payables/${encodeURIComponent(payableAccountId)}/ledger?page=${page}&size=${size}`,
    context,
  )
}

function postAction(
  context: RequestContext,
  requestId: string,
  action: 'submission' | 'withdrawal' | 'draft-reopen'
    | 'supplier-review' | 'shipment-completion',
  input: PurchaseRequestActionInput,
) {
  return api.post<PurchaseRequest, PurchaseRequestActionInput>(
    `${purchaseRequestPath(requestId)}/${action}`,
    context,
    input,
  )
}

function purchaseRequestPath(requestId: string) {
  return `/api/v1/purchase-requests/${encodeURIComponent(requestId)}`
}
