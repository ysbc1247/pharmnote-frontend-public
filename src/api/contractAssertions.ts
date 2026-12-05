import type {
  AccountResponse,
  ApplySupplierPaymentRequest,
  AdminUserResponse,
  ApiResponseAccountResponse,
  AuthTokenResponse,
  CourierRequestResponse,
  CourierStatementResponse,
  CourierUnshippedLineResponse,
  DashboardSummaryResponse,
  InventoryMovementResponse,
  PaymentResponse,
  ProductResponse,
  ProductVariantResponse,
  PurchaseRequestDto,
  PurchaseStatementDto,
  PurchaseTransactionResponse,
  SalesTransactionResponse,
  StockBalanceResponse,
  SupplierPayableAccountDto,
  SupplierPayableLedgerDto,
  SupplierPaymentDto,
  SupplierResponse,
  TenantWorkflowStatusResponse,
  VisitScheduleResponse,
  VisitSessionResponse,
  VisitSettlementResponse,
} from './generated'
import type {
  Account,
  ApplySupplierPaymentInput,
  AdminUser,
  ApiEnvelope,
  AuthSession,
  CourierRequest,
  CourierStatement,
  CourierUnshippedLine,
  DashboardSummary,
  InventoryMovement,
  Payment,
  Product,
  ProductVariant,
  Purchase,
  PurchaseRequest,
  PurchaseStatement,
  SalesTransaction,
  StockBalance,
  SupplierPayableAccount,
  SupplierPayableLedgerEntry,
  SupplierPayment,
  Supplier,
  VisitSchedule,
  VisitSession,
  VisitSettlement,
  WorkflowStatus,
} from './types'

type AssertAssignable<Expected, Actual extends Expected> = Actual

export type AccountContract = AssertAssignable<AccountResponse, Account>
export type AdminUserContract = AssertAssignable<AdminUserResponse, AdminUser>
export type SupplierPaymentContract = AssertAssignable<SupplierPaymentDto, SupplierPayment>
export type AccountEnvelopeContract = AssertAssignable<
  ApiResponseAccountResponse,
  ApiEnvelope<Account>
>
export type AuthSessionContract = AssertAssignable<AuthTokenResponse, AuthSession>
export type CourierRequestContract = AssertAssignable<
  CourierRequestResponse,
  CourierRequest
>
export type CourierStatementContract = AssertAssignable<
  CourierStatementResponse,
  CourierStatement
>
export type CourierUnshippedContract = AssertAssignable<
  CourierUnshippedLineResponse,
  CourierUnshippedLine
>
export type DashboardContract = AssertAssignable<
  DashboardSummaryResponse,
  DashboardSummary
>
export type InventoryMovementContract = AssertAssignable<
  InventoryMovementResponse,
  InventoryMovement
>
export type PaymentContract = AssertAssignable<PaymentResponse, Payment>
export type ProductContract = AssertAssignable<ProductResponse, Product>
export type ProductVariantContract = AssertAssignable<
  ProductVariantResponse,
  ProductVariant
>
export type PurchaseContract = AssertAssignable<
  PurchaseTransactionResponse,
  Purchase
>
export type PurchaseRequestContract = AssertAssignable<
  PurchaseRequestDto,
  PurchaseRequest
>
export type PurchaseStatementContract = AssertAssignable<
  PurchaseStatementDto,
  PurchaseStatement
>
export type SupplierPayableAccountContract = AssertAssignable<
  SupplierPayableAccountDto,
  SupplierPayableAccount
>
export type SupplierPayableLedgerContract = AssertAssignable<
  SupplierPayableLedgerDto,
  SupplierPayableLedgerEntry
>
export type SalesContract = AssertAssignable<
  SalesTransactionResponse,
  SalesTransaction
>
export type StockBalanceContract = AssertAssignable<
  StockBalanceResponse,
  StockBalance
>
export type SupplierContract = AssertAssignable<SupplierResponse, Supplier>
export type WorkflowStatusContract = AssertAssignable<
  TenantWorkflowStatusResponse,
  WorkflowStatus
>
export type VisitScheduleContract = AssertAssignable<
  VisitScheduleResponse,
  VisitSchedule
>
export type VisitSessionContract = AssertAssignable<
  VisitSessionResponse,
  VisitSession
>
export type VisitSettlementContract = AssertAssignable<
  VisitSettlementResponse,
  VisitSettlement
>

export type SupplierPaymentInputContract = AssertAssignable<ApplySupplierPaymentRequest, ApplySupplierPaymentInput>
