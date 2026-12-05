import type { CourierCompletionCommand, CourierCompletionResult } from '../api/courierSettlement'
import { api, type RequestContext } from '../api/client'
import type {
  AdjustCourierPurchasePriceRequest,
  CancelCourierRequestRequest,
  ReverseSupplierPaymentRequest,
  SupplierPaymentReversalResultDto,
} from '../api/generated'
import type {
  ApplySupplierPaymentInput,
  CreateSupplierOpeningBalanceInput,
  CourierRequest,
  PurchaseStatement,
  SupplierPayableAccount,
  SupplierPayableResponsibleUser,
  SupplierPayment,
  SupplierPaymentApplicationResult,
} from '../api/types'

export function startCourierReview(
  context: RequestContext,
  requestId: string,
) {
  return api.post<CourierRequest, undefined>(
    `/api/v1/supplier/courier-requests/${encodeURIComponent(requestId)}/review`,
    context,
  )
}

export function requestCourierRevision(
  context: RequestContext,
  requestId: string,
  input: CancelCourierRequestRequest,
) {
  return api.post<CourierRequest, CancelCourierRequestRequest>(
    `/api/v1/supplier/courier-requests/${encodeURIComponent(requestId)}/revision-request`,
    context,
    input,
  )
}

export function adjustCourierPurchasePrice(
  context: RequestContext,
  requestId: string,
  input: AdjustCourierPurchasePriceRequest,
) {
  return api.post<CourierRequest, AdjustCourierPurchasePriceRequest>(
    `/api/v1/supplier/courier-requests/${encodeURIComponent(requestId)}/purchase-price-adjustment`,
    context,
    input,
  )
}

export function completeCourierShipment(
  context: RequestContext,
  requestId: string,
  input: CourierCompletionCommand,
) {
  return api.post<CourierCompletionResult, CourierCompletionCommand>(
    `/api/v1/supplier/courier-requests/${encodeURIComponent(requestId)}/completion`,
    context,
    input,
  )
}

export function listCourierTradeStatements(
  context: RequestContext,
  requestId: string,
) {
  return api.get<PurchaseStatement[]>(
    `/api/v1/courier-requests/${encodeURIComponent(requestId)}/trade-statements`,
    context,
  )
}

export function listSupplierPayableResponsibleUsers(context: RequestContext) {
  return api.get<SupplierPayableResponsibleUser[]>(
    '/api/v1/supplier-payables/responsible-users',
    context,
  )
}

export function createSupplierOpeningBalance(
  context: RequestContext,
  input: CreateSupplierOpeningBalanceInput,
) {
  return api.post<SupplierPayableAccount, CreateSupplierOpeningBalanceInput>(
    '/api/v1/supplier-payables/opening-balances',
    context,
    input,
  )
}

export function applySupplierPayment(
  context: RequestContext,
  payableAccountId: string,
  input: ApplySupplierPaymentInput,
) {
  return api.post<SupplierPaymentApplicationResult, ApplySupplierPaymentInput>(
    `/api/v1/supplier-payables/${encodeURIComponent(payableAccountId)}/applications`,
    context,
    input,
  )
}

export function listSupplierPayments(
  context: RequestContext,
  payableAccountId: string,
  page = 0,
  size = 100,
) {
  return api.get<SupplierPayment[]>(
    `/api/v1/supplier-payables/${encodeURIComponent(payableAccountId)}/payments?page=${page}&size=${size}`,
    context,
  )
}

export function reverseSupplierPayment(
  context: RequestContext,
  payableAccountId: string,
  supplierPaymentId: string,
  input: ReverseSupplierPaymentRequest,
) {
  return api.post<SupplierPaymentReversalResultDto, ReverseSupplierPaymentRequest>(
    `/api/v1/supplier-payables/${encodeURIComponent(payableAccountId)}/payments/${encodeURIComponent(supplierPaymentId)}/reversal`,
    context,
    input,
  )
}
