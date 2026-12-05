import type { CompleteCourierRequestRequest, CourierCompletionResponse } from './generated'

/** Shared completion/detail projection; absent historical fees must remain unknown. */
export type CourierSettlement = Pick<CourierCompletionResponse,
  'goodsSettlementAmount' | 'shippingFee' | 'representativeSettlementTotal' | 'representativeBalanceAfter' |
  'shippingFeeConfirmed' | 'shippingFeeConfirmedAt' | 'shippingFeeConfirmedByUserId' | 'shippingFeeConfirmedByUserName'>
export type CourierCompletionCommand = CompleteCourierRequestRequest & { shippingFee: number }
export type CourierCompletionResult = CourierCompletionResponse & CourierSettlement
export const MAX_COURIER_SHIPPING_FEE = 999_999_999_999
export function parseCourierShippingFee(value: string): number | null {
  if (!/^\d+$/.test(value)) return null
  const amount = Number(value)
  return Number.isSafeInteger(amount) && amount <= MAX_COURIER_SHIPPING_FEE ? amount : null
}
