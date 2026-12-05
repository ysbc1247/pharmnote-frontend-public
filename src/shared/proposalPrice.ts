// PPR/APM proposal prices persist as whole KRW; SPP and transaction units differ.
export function isWholeWonProposalPrice(value: string, optional = false): boolean {
  if (value.trim() === '') return optional
  const amount = Number(value)
  return Number.isSafeInteger(amount) && amount >= 0
}

export const WHOLE_WON_PROPOSAL_PRICE_MESSAGE = '가격은 0 이상의 원 단위 정수로 입력해 주세요.'
