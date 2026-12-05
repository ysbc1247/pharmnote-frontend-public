import type { CourierSettlement } from './courierSettlement'
import type { AccountResponse, AccountProductMappingResponse, ApplySupplierPaymentRequest, StockBalanceResponse, CourierRequestDetailResponse, CourierRequestResponse, InternalSupplyStatementLineResponse, InternalSupplyStatementResponse, PackUnitResponse, ProductPriceResponse, ProductResponse, ProductVariantResponse, PurchaseStatementDto, PurchaseStatementLineDto, PurchaseTransactionResponse, ReturnPurchaseRequestRequest, SupplierPaymentDto } from './generated'

export type Role = 'admin' | 'sales_rep' | 'supplier'

export interface PageMeta {
  page: number
  size: number
  totalElements: number
  totalPages: number
}

export interface ApiEnvelope<T> {
  data: T
  meta: PageMeta | null
  correlationId: string
}

export interface FieldError {
  field: string
  message: string
}

export interface ApiErrorPayload {
  code: string
  message: string
  detail?: string | null
  fieldErrors?: FieldError[]
  correlationId?: string
  retryable?: boolean
}

export interface UserSummary {
  id: string
  displayName: string
  role: Role
  roles: Role[]
  supplierId?: string | null
  productManagementEnabled?: boolean
  status?: 'pending_activation' | 'active' | 'locked' | 'inactive'
}

export interface AdminUser {
  id: string
  loginId: string
  name: string
  phone: string | null
  email: string | null
  businessName: string | null
  registrationNo: string | null
  businessType: string | null
  businessItem: string | null
  representativeName: string | null
  postalCode: string | null
  address1: string | null
  address2: string | null
  supplierId: string | null
  centralInventoryCountEnabled: boolean
  productManagementEnabled: boolean
  roles: Role[]
  status: 'pending_activation' | 'active' | 'locked' | 'inactive'
  mustChangePassword: boolean
  failedLoginCount: number
  lockedUntil: string | null
  lastLoginAt: string | null
  createdAt: string
  updatedAt: string
  versionToken: number
  invitation: InvitationSummary | null
}

export interface InvitationSummary {
  status: 'not_sent' | 'sending' | 'sent' | 'failed' | 'expired' | 'revoked' | 'used'
  requestedByUserId: string
  sentAt: string | null
  expiresAt: string | null
  failedAt: string | null
  revokedAt: string | null
  usedAt: string | null
  createdAt: string
  revocationReason: string | null
  deliveryAttemptCount: number
  deliveryErrorCode: string | null
}

export interface TenantSummary {
  id: string
  subdomain: string
  name: string
  timezone: string
  currencyCode: string
}

export interface AuthSession {
  masterkeyEnabled?: boolean
  impersonation?: { sessionId: string; masterUserId: string; masterTenantId: string; masterDisplayName: string; expiresAt: string } | null
  accessToken: string
  refreshToken: string
  tokenType: 'Bearer'
  expiresInSeconds: number
  refreshExpiresAt: string
  user: UserSummary
  tenant: TenantSummary
}

export interface Account extends Pick<AccountResponse, 'createdByUserId' | 'createdByUserName'> {
  id: string
  code: string
  name: string
  ownerUserId: string
  businessRegistrationNumber: string | null
  pharmacyLicenseNumber: string | null
  businessType: string | null
  businessItem: string | null
  licenseNumber: string | null
  email: string | null
  representativeName: string | null
  primaryContactName: string | null
  phone: string | null
  mobilePhone: string | null
  addressLine1: string | null
  addressLine2: string | null
  postalCode: string | null
  deliveryRecipientName: string | null
  deliveryPhone: string | null
  deliveryAddressLine1: string | null
  deliveryAddressLine2: string | null
  deliveryPostalCode: string | null
  usePrimaryContactForDelivery: boolean
  usePrimaryAddressForDelivery: boolean
  visitFrequencyCode: 'weekly' | 'twice_monthly' | 'monthly' | 'ad_hoc' | null
  defaultPaymentAmount: number | null
  shareMessageTemplate: string | null
  memo: string | null
  currentReceivableBalance: number
  creditLimit: number | null
  lastVisitAt: string | null
  status: string
  updatedByUserId: string
  productMappings: AccountProductMapping[]
  createdAt: string
  updatedAt: string
}

export interface AccountProductMapping extends Pick<AccountProductMappingResponse, 'accountSalePriceEffectiveFrom' | 'displayOrder' | 'versionToken'> {
  id: string
  accountId: string
  productId: string
  preferred: boolean
  priceFloor: number | null
  accountDefaultPrice: number | null
  note: string | null
  status: string
  updatedAt: string
}

export interface AccountTransfer {
  id: string
  accountId: string
  fromOwnerUserId: string
  toOwnerUserId: string
  receivableBalanceSnapshot: number
  reason: string | null
  transferredAt: string
  transferredByUserId: string
  idempotencyKey: string
}

export interface ProductVariant extends Pick<ProductVariantResponse, 'sizeOption' | 'displayOrder'> {
  id: string
  productId: string
  sku: string | null
  variantCode: string | null
  variantName: string | null
  displayName: string
  specificationText: string | null
  barcode: string | null
  baseUnit: string
  salesIncrementQuantity: number
  status: string
  versionToken: number
  packUnits: PackUnit[]
}

export interface PackUnit extends Pick<PackUnitResponse, 'unitCode' | 'purchaseEnabled' | 'displayOrder'> {
  id: string
  productVariantId: string
  name: string
  conversionQuantity: number
  defaultPurchase: boolean
  status: string
  versionToken: number
}

export interface Product extends Pick<ProductResponse, 'baseUnitCode' | 'createdAt' | 'createdByUserId' | 'updatedByUserId' | 'createdByUserName' | 'updatedByUserName'> {
  id: string
  code: string | null
  name: string
  productNameAbbr?: string | null
  manufacturerName: string | null
  categoryId: string
  categoryName: string | null
  productFamilyId: string | null
  familyDisplayOrder: number | null
  defaultSalePrice: number
  dispatchUnitPrice?: number | null
  recommendedRetailPrice?: number | null
  memo?: string | null
  activationReady?: boolean
  hasCurrentDefaultSalePrice?: boolean
  taxType: string
  status: string
  versionToken: number
  variants: ProductVariant[]
  updatedAt: string
}

export interface ProductFamilyChild {
  productId: string
  code: string | null
  name: string
  familyDisplayOrder: number
  status: string
  variants: ProductVariant[]
  currentDefaultSalePrice: ProductPrice | null
}

export interface ProductFamily {
  id: string
  familyCode: string | null
  name: string
  categoryId: string | null
  categoryName: string | null
  displayOrder: number
  memo: string | null
  active: boolean
  childProductCount: number
  children: ProductFamilyChild[]
  createdByUserId: string
  updatedByUserId: string
  createdAt: string
  updatedAt: string
  entityVersion: number
}

export interface ProductFamilyChildInput {
  productId: string
  displayOrder: number
}

export interface ProductFamilyInput {
  familyCode: string | null
  name: string
  categoryId: string | null
  displayOrder: number
  memo: string | null
  active: boolean
  products: ProductFamilyChildInput[]
}

export interface ProductCategory {
  id: string
  name: string
  active: boolean
  versionToken: number
  createdAt: string
  updatedAt: string
}

export interface ProductPrice extends Pick<ProductPriceResponse, 'changeReason'> {
  id: string
  productId: string
  unitPrice: number
  priceType: string
  effectiveFrom: string
  effectiveTo: string | null
  status: string
  createdAt: string
  createdBy: string
}

export interface SupplierProductPrice {
  id: string
  purchaseBaseUnitPrice: number
  effectiveFrom: string
  effectiveTo: string | null
  status: string
}

export interface SupplierProductMapping {
  id: string
  productId: string
  supplierProductCode: string | null
  supplierProductName: string | null
  courierDirectEnabled: boolean
  status: string
  prices: SupplierProductPrice[]
  versionToken: number
}

export interface Supplier {
  id: string
  code: string
  name: string
  businessRegistrationNumber: string | null
  contactName: string | null
  phone: string | null
  email: string | null
  address: string | null
  courierDirectEnabled: boolean
  warehouseReceiptEnabled: boolean
  notes: string | null
  supplierUserId: string | null
  status: string
  productMappings: SupplierProductMapping[]
  versionToken: number
}

export interface StockBalance extends Pick<StockBalanceResponse, 'productId' | 'productName' | 'variantName' | 'productSpecification' | 'baseUnitCode' | 'productCategory' | 'productFamilyId' | 'productFamilyName' | 'stockLocationOwnerName' | 'stockLocationStatus'> {
  id: string
  stockLocationId: string
  stockLocationName: string | null
  stockLocationType: string | null
  productVariantId: string
  productVariantName: string | null
  productVariantSku: string | null
  quantity: number
  averageUnitCost: number | null
  lastMovementAt: string | null
  updatedAt: string
}

export interface StockLocation {
  id: string
  code: string
  name: string
  locationType: string
  ownerUserId: string | null
  status: string
}

export interface InventoryMovement {
  id: string
  stockLocationId: string
  stockLocationName: string | null
  stockLocationType: string | null
  productVariantId: string
  productVariantName: string | null
  productVariantSku: string | null
  movementType: string
  signedQuantity: number
  unitCostSnapshot: number | null
  sourceType: string
  sourceId: string
  occurredAt: string
  idempotencyKey: string
}

export interface SalesTransaction {
  id: string
  accountId: string
  salesRepUserId: string
  transactionType: string
  status: string
  transactionAt: string
  totalAmount: number
  note: string | null
}

export interface Payment {
  id: string
  accountId: string
  paymentMethod: string
  amount: number
  status: string
  paidAt: string
  balanceAfter: number
  reference: string | null
}

export interface Purchase extends Pick<PurchaseTransactionResponse, 'originalTransactionId' | 'postedAt' | 'postedByUserId' | 'reversalTransactionId' | 'reversalReason' | 'reversedAt' | 'reversedByUserId'> {
  id: string
  supplierId: string
  stockLocationId: string | null
  purchaserUserId: string
  status: string
  purchaseType: string
  transactionDate: string
  totalAmount: number
  note: string | null
  details: PurchaseDetail[]
}

export interface PurchaseDetail {
  id: string
  productVariantId: string
  supplierProductMappingId: string
  packUnitId: string | null
  packCount: number | null
  conversionQuantitySnapshot: number
  purchasedBaseQuantity: number
  bonusBaseQuantity: number
  bonusPackUnitId: string | null
  bonusPackCount: number | null
  bonusConversionQuantitySnapshot: number | null
  totalReceivedBaseQuantity: number
  purchaseBaseUnitPriceSnapshot: number
  purchaseAmount: number
  effectiveUnitCost: number
}

export interface InternalSupply {
  id: string
  fromStockLocationId: string
  toStockLocationId: string | null
  originalTransactionId: string | null
  status: string
  supplyDate: string
  totalValue: number
  postedAt: string | null
  postedByUserId: string | null
  receivedAt: string | null
  receivedByUserId: string | null
  idempotencyKey: string | null
  note: string | null
  internalSupplyNo: string
  salesRepUserId: string
  releaseModeSnapshot: InternalSupplyReleaseMode
  revisionNo: number
  version: number
  submittedAt: string | null
  reviewStartedAt: string | null
  reviewedByUserId: string | null
  returnedAt: string | null
  returnReason: string | null
  negativeStockConfirmed: boolean
  negativeStockReasonCode: string | null
  negativeStockReasonDetail: string | null
  finalTradeStatementId: string | null
  internalReceivableLedgerId: string | null
  details: Array<{
    id: string
    productVariantId: string
    productId: string | null
    productCode: string | null
    productName: string | null
    productNameAbbr: string | null
    variantName: string | null
    specification: string | null
    unitCode: string | null
    quantity: number
    unitCostSnapshot: number | null
    dispatchUnitPriceSnapshot: number
    suggestedDispatchUnitPriceSnapshot: number
    dispatchPriceChangeReasonCode: string | null
    dispatchPriceChangeReasonDetail: string | null
    amount: number
    sourceInventoryMovementId: string | null
    destinationInventoryMovementId: string | null
  }>
}

export type InternalSupplyReleaseMode = 'immediate' | 'admin_approval'

export interface CentralSupplyConfig {
  releaseMode: InternalSupplyReleaseMode
  policyVersion: number
  changedAt: string | null
  changeReason: string | null
}

export interface InternalReceivableAccount {
  id: string
  responsibleUserId: string
  responsibleUserName: string
  currentReceivableAmount: number
  version: number
  updatedAt: string
}

export interface InternalReceivableLedgerEntry {
  id: string
  accountId: string
  entryType: 'internal_supply' | 'internal_supply_reversal' | string
  amountDelta: number
  balanceAfter: number
  sourceInternalSupplyId: string | null
  occurredAt: string
  remark: string | null
}

export interface InternalSupplyStatement extends Pick<InternalSupplyStatementResponse, 'supplyAmount' | 'vatAmount'> {
  id: string
  statementNo: string
  status: string
  statementDate: string
  sellerName: string
  sellerRegistrationNoSnapshot: string | null
  buyerName: string
  buyerRegistrationNoSnapshot: string | null
  responsibleUserName: string
  totalAmount: number
  previousReceivableBalance: number | null
  currentReceivableBalance: number | null
  reversalOfStatementId: string | null
  lines: Array<Pick<InternalSupplyStatementLineResponse, 'enteredQuantitySnapshot' | 'packUnitNameSnapshot' | 'packUnitCodeSnapshot' | 'baseUnitsPerPackSnapshot' | 'packUnitPriceSnapshot' | 'packInputDescriptionSnapshot'> & {
    lineNo: number
    productCode: string | null
    productName: string
    variantName: string | null
    unitCode: string
    quantity: number
    unitPrice: number
    amount: number
  }>
}

export interface ReturnInspection {
  id: string
  salesTransactionDetailId: string
  stockLocationId: string
  productVariantId: string
  quantity: number
  status: string
  inspectedByUserId: string | null
  inspectedAt: string | null
  reason: string | null
  createdAt: string
  updatedAt: string
}

export interface OrderRequest {
  id: string
  accountId: string
  visitSessionId: string | null
  visitSessionDetailId: string | null
  courierRequestDetailId: string | null
  productVariantId: string
  requestedQuantity: number
  fulfilledQuantity: number
  fulfillmentMethod: string | null
  status: string
  requestedAt: string
  resolvedAt: string | null
  note: string | null
}

export interface CourierRequestLine extends Pick<CourierRequestDetailResponse,
  'recommendedPriceReferenceDate' | 'priceOverriddenByUserId' | 'priceOverriddenAt' | 'priceProvenanceRefreshRequired'> {
  id: string
  productVariantId: string
  productCode: string | null
  productName: string | null
  variantName: string | null
  supplierProductMappingId: string | null
  supplierProductCode: string | null
  requestedQuantity: number
  shippedQuantity: number
  shortageQuantity: number
  saleUnitPrice: number
  recommendedSalePrice?: number
  recommendedPriceSourceType?: string
  recommendedPriceSourceId?: string | null
  priceChangeReason?: string | null
  purchaseUnitPrice?: number | null
  requestedPurchaseUnitPrice: number | null
  currentPurchaseUnitPrice: number | null
  purchasePriceAdjustmentReason: string | null
  purchasePriceAdjustedAt: string | null
  requestLineMemo: string | null
  supplierLineMemo: string | null
  status: 'pending' | 'shipped' | 'cancelled'
}

export type CourierRequestStatus =
  | 'requested'
  | 'in_review'
  | 'revision_requested'
  | 'completed'
  | 'cancelled'

export interface CourierRequest extends CourierSettlement, Pick<CourierRequestResponse, 'priceProvenanceRefreshRequired'> {
  id: string
  requestNo: string | null
  accountId: string
  accountName: string | null
  salesRepUserId: string
  salesRepName: string | null
  supplierId: string | null
  supplierName: string | null
  fulfillmentSourceType: 'external_supplier' | 'tenant_central' | 'vehicle' | null
  fulfillmentStockLocationId?: string | null
  status: CourierRequestStatus
  recipientName: string
  phone: string
  addressLine1: string
  addressLine2: string | null
  postalCode: string | null
  requestedAt: string
  completedAt: string | null
  note: string | null
  lines: CourierRequestLine[]
}

export interface CourierUnshippedLine {
  courierRequestId: string
  courierRequestDetailId: string
  accountId: string
  supplierId: string
  productVariantId: string
  requestedQuantity: number
  shippedQuantity: number
  shortageQuantity: number
  requestedAt: string
  completedAt: string | null
}

export interface CourierStatement {
  courierRequestId: string
  courierShipmentId: string
  supplierStatementNumber: string | null
  completedAt: string
  recipientName: string
  phone: string
  addressLine1: string
  addressLine2: string | null
  postalCode: string | null
  lines: Array<{
    productVariantId: string
    shippedQuantity: number
    saleUnitPrice: number
  }>
}

export interface VisitSchedule {
  id: string
  accountId: string
  ownerUserId: string
  scheduledDate: string
  note: string | null
  status: 'scheduled' | 'completed' | 'cancelled'
  completionType: 'manual' | 'automatic' | null
  completedAt: string | null
  completedByUserId: string | null
  salesTransactionId: string | null
  cancellationReason: string | null
  cancelledAt: string | null
  cancelledByUserId: string | null
  createdByUserId: string
  createdAt: string
  updatedAt: string
}

export interface VisitSessionLine {
  id: string
  productVariantId: string
  lineType: 'sale' | 'return' | 'sample'
  requestedQuantity: number
  saleQuantity: number
  backorderQuantity: number
  recommendedUnitPrice: number | null
  saleUnitPrice: number | null
  note: string | null
  updatedAt: string
}

export interface VisitSession {
  id: string
  accountId: string
  salesRepUserId: string
  visitScheduleId: string | null
  status: 'in_progress' | 'finalized'
  startedAt: string
  lastSavedAt: string
  finalizedAt: string | null
  vehicleCheckedAt: string | null
  clientConfirmedAt: string | null
  clientConfirmationMethod: string | null
  restockCompletedAt: string | null
  restockCompletedByUserId: string | null
  saleAmount: number
  returnAmount: number
  sampleAmount: number
  paymentAmount: number
  receivableBalanceAfter: number | null
  note: string | null
  details: VisitSessionLine[]
}

export interface VisitSettlement {
  visitSessionId: string
  saleAmount: number
  returnAmount: number
  sampleAmount: number
  netSalesAmount: number
  currentReceivableBalance: number
  suggestedPaymentAmount: number
}

export interface AuditEvent {
  id: string
  actorUserId: string | null
  action: string
  entityType: string
  entityId: string | null
  correlationId: string
  metadata: Record<string, string>
  occurredAt: string
}

export interface WorkflowStatus {
  id: string
  workflowType: string
  statusCode: string
  displayNameKo: string
  displayOrder: number
  colorToken: string | null
}

export interface DashboardSummary {
  inventoryQuantity: number
  inventoryValue: number | null
  receivableBalance: number
  salesTotal: number
  purchaseTotal: number | null
  openOrderCount: number
  pendingCourierCount: number
}

export type PurchaseRequestStatus =
  | 'draft'
  | 'submitted'
  | 'supplier_reviewing'
  | 'returned'
  | 'completed'

export type PurchaseLineAction = 'purchase' | 'return'

export interface PurchaseRequestLineInput {
  supplierProductId: string
  productVariantId: string
  chargeablePackUnitId: string
  chargeableQuantity: number
  bonusPackUnitId: string | null
  bonusQuantity: number
  promotionMemo: string | null
  lineAction: PurchaseLineAction
  purchaseBaseUnitPrice: number | null
  returnReasonCode: string | null
  returnMemo: string | null
}

export interface PurchaseRequestLine {
  id: string
  lineNo: number
  displayOrder: number
  supplierProductId: string
  productId: string | null
  productCode: string | null
  productName: string | null
  productFamilyId: string | null
  productFamilyName: string | null
  productVariantId: string
  productVariantName: string | null
  productVariantSpecification: string | null
  chargeableProductPackUnitId: string
  chargeablePackUnitName: string | null
  chargeableUnitCodeSnapshot: string
  chargeableBaseUnitsPerUnitSnapshot: number
  chargeableEnteredQuantity: number
  chargeableBaseQuantity: number
  bonusProductPackUnitId: string | null
  bonusPackUnitName: string | null
  bonusUnitCodeSnapshot: string | null
  bonusBaseUnitsPerUnitSnapshot: number | null
  bonusEnteredQuantity: number
  bonusBaseQuantity: number
  receivedBaseQuantity: number
  requestedSupplierProductPriceId: string | null
  requestedPurchaseBaseUnitPriceSnapshot: number
  requestedPurchaseAmount: number
  confirmedPurchaseBaseUnitPriceSnapshot: number
  confirmedPurchaseAmount: number
  bonusInclusiveAverageUnitCost: number
  promotionMemo: string | null
  lineAction: PurchaseLineAction
  signedFinalPurchaseAmount: number
  supplierPriceChangedByUserId: string | null
  supplierPriceChangedAt: string | null
  lineReturnReasonCode: string | null
  lineReturnMemo: string | null
  versionToken: number
}

export interface PurchaseRequestPriceAdjustment {
  id: string
  purchaseRequestDetailId: string
  adjustmentSequenceNo: number
  previousPurchaseBaseUnitPrice: number
  adjustedPurchaseBaseUnitPrice: number
  adjustmentReasonCode: string | null
  appliedToRequest: boolean
  supplierProductPriceId: string | null
  adjustedAt: string
}

export interface PurchaseRequest {
  id: string
  requestNo: string
  revisionNo: number
  supplierId: string
  supplierName: string | null
  requesterUserId: string
  requesterName: string | null
  destinationStockLocationId: string
  destinationStockLocationName: string | null
  status: PurchaseRequestStatus
  requestedTotalAmount: number
  confirmedTotalAmount: number | null
  requestedGrossPurchaseAmount: number
  requestedReturnAmount: number
  supplierFinalGrossPurchaseAmount: number | null
  supplierFinalReturnAmount: number | null
  requestedReturnBaseQuantity: number
  requestedTotalBaseQuantity: number
  bonusTotalBaseQuantity: number
  totalReceivedBaseQuantity: number
  netVehicleStockChangeBaseQuantity: number
  submittedAt: string | null
  lastSubmittedAt: string | null
  supplierOpenedAt: string | null
  returnedAt: string | null
  returnReasonCode: string | null
  returnMemo: string | null
  completedAt: string | null
  postedPurchaseTransactionId: string | null
  finalPurchaseStatementId: string | null
  versionToken: number
  lines: PurchaseRequestLine[]
  priceAdjustments: PurchaseRequestPriceAdjustment[]
  linePage: number
  lineSize: number
  lineTotalElements: number
  lineTotalPages: number
}

export interface CreatePurchaseRequestDraftInput {
  supplierId: string
  lines: PurchaseRequestLineInput[]
  idempotencyKey: string
}

export interface SavePurchaseRequestDraftInput {
  versionToken: number
  lines: PurchaseRequestLineInput[]
  idempotencyKey: string
}

export interface PurchaseRequestActionInput {
  versionToken: number
  idempotencyKey: string
}

export interface ReturnPurchaseRequestInput extends PurchaseRequestActionInput, Pick<ReturnPurchaseRequestRequest, 'lineRemarks'> {
  reasonCode: string
  memo: string | null
}

export interface AdjustPurchaseRequestPriceInput
  extends PurchaseRequestActionInput {
  requestDetailId: string
  adjustedPurchaseBaseUnitPrice: number
  reasonCode?: string | null
}

export interface PrintPurchaseStatementInput {
  outputFormat: 'pdf' | 'print'
  printReason: string | null
  idempotencyKey: string
}

export interface PurchaseStatementLine extends Pick<PurchaseStatementLineDto, 'productNameAbbrSnapshot' | 'productCodeSnapshot' | 'enteredQuantitySnapshot' | 'packUnitNameSnapshot' | 'packUnitCodeSnapshot' | 'baseUnitsPerPackSnapshot' | 'packUnitPriceSnapshot'> {
  id: string
  lineNo: number
  lineType: string
  productNameSnapshot: string
  variantNameSnapshot: string | null
  quantityBase: number
  baseUnitCodeSnapshot: string
  baseUnitPriceSnapshot: number
  lineAmount: number
  packInputDescriptionSnapshot: string | null
  promotionMemoSnapshot: string | null
}

export interface PurchaseStatement extends Pick<PurchaseStatementDto, 'goodsSettlementAmount' | 'shippingFee' | 'shippingFeeSupplyAmount' | 'shippingFeeVatAmount'> {
  id: string
  statementNo: string
  versionNo: number
  statementStatus: string
  statementTypeCode: 'external_purchase' | 'account_sale' | string
  purchaseRequestHeaderId: string | null
  requestRevisionNoSnapshot: number
  purchaseTransactionId: string | null
  supplierId: string | null
  supplierNameSnapshot: string
  supplierRegistrationNoSnapshot: string | null
  supplierBusinessTypeSnapshot: string | null
  supplierBusinessItemSnapshot: string | null
  supplierRepresentativeNameSnapshot: string | null
  supplierAddressSnapshot: string | null
  buyerLegalNameSnapshot: string
  buyerRegistrationNoSnapshot: string | null
  buyerBusinessTypeSnapshot: string | null
  buyerBusinessItemSnapshot: string | null
  buyerRepresentativeNameSnapshot: string | null
  buyerAddressSnapshot: string | null
  responsibleUserNameSnapshot: string
  deliveryLocationNameSnapshot: string | null
  receiverNameSnapshot: string | null
  statementDate: string
  supplyAmount: number
  vatAmount: number
  totalAmount: number
  previousPayableBalanceSnapshot: number | null
  currentPayableBalanceSnapshot: number | null
  issuedAt: string
  sourceSalesTransactionId: string | null
  sourceCourierShipmentId: string | null
  sellerPartyType: 'supplier' | 'tenant' | 'sales_rep' | string
  sellerTenantId?: string | null
  sellerSalesRepUserId?: string | null
  buyerPartyType: 'tenant' | 'account' | 'sales_rep' | string
  buyerTenantId?: string | null
  buyerAccountId: string | null
  buyerSalesRepUserId?: string | null
  lines: PurchaseStatementLine[]
}

export interface SupplierPayableAccount {
  id: string
  supplierId: string
  supplierName: string | null
  responsibleUserId: string
  responsibleUserName: string | null
  currentPayableAmount: number
  openingBalanceAmount: number
  totalGrossPurchaseAmount: number
  totalReturnAmount: number
  totalPaymentAmount: number
  currentReceivableAmount: number
  availableAdvanceAmount: number
  latestTransactionAt: string | null
  latestPaymentAt: string | null
  versionToken: number
}

export interface SupplierPayableResponsibleUser {
  id: string
  name: string
  openingBalanceRegistered: boolean
  openingBalanceAccountId: string | null
  openingBalanceAmount: number | null
  openingBalanceEffectiveBusinessDate: string | null
  openingBalanceRemark: string | null
}

export interface CreateSupplierOpeningBalanceInput {
  responsibleUserId: string
  effectiveBusinessDate: string
  amount: number
  remark: string
  idempotencyKey: string
}

export interface SupplierPayableLedgerEntry {
  id: string
  ledgerSequenceNo: number
  effectiveBusinessDate: string
  entryType: string
  amountDelta: number
  balanceAfter: number
  sourcePurchaseTransactionId: string | null
  sourcePurchaseTransactionNo: string | null
  sourcePurchaseChannel: string | null
  sourceSupplierPaymentId: string | null
  grossPurchaseAmount: number
  returnAmount: number
  remark: string | null
  createdAt: string
  appliedAmount: number
  remainingAmount: number
  settlementStatus: 'open' | 'partially_settled' | 'settled' | 'not_applicable'
}

export interface SupplierPaymentApplication {
  id: string
  applicationBatchId: string
  supplierPaymentId: string
  targetSupplierPayableLedgerId: string
  sourceSelectionSequenceNo: number
  targetSelectionSequenceNo: number
  appliedAmount: number
  applicationType: 'application' | 'reversal'
  reversalOfApplicationId: string | null
  appliedAt: string
}

export interface SupplierPayment extends Pick<SupplierPaymentDto, 'balanceBefore' | 'balanceAfter' | 'reversalSupplierPaymentId' | 'reversedAt' | 'reversedByUserId' | 'reversedByUserName' | 'reversalReason' | 'reversalBalanceAfter'> {
  id: string
  paymentNo: string
  paymentDate: string
  paymentAmount: number
  unappliedAmount: number
  paymentMethodCode: string
  referenceText: string | null
  memo: string | null
  status: string
  reversalOfSupplierPaymentId: string | null
  recordedByUserId: string
  recordedByUserName: string | null
  postedAt: string
  applications: SupplierPaymentApplication[]
}

export interface ApplySupplierPaymentInput extends Pick<ApplySupplierPaymentRequest, 'paymentDate'> {
  expectedPayableVersion: number
  advancePaymentIdsInSelectionOrder: string[]
  targetLedgerIdsInSelectionOrder: string[]
  cashAmount: number
  paymentMethodCode: string
  referenceText: string | null
  memo: string | null
  idempotencyKey: string
}

export interface SupplierPaymentApplicationResult {
  applicationBatchId: string
  cashSupplierPaymentId: string | null
  cashSupplierPaymentNo: string | null
  appliedAmount: number
  unappliedCashAmount: number
  currentReceivableAmount: number
  availableAdvanceAmount: number
  applicationIds: string[]
}
