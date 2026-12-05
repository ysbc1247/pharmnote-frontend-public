import type { CourierSettlement } from '../api/courierSettlement'
import { parseCourierShippingFee } from '../api/courierSettlement'
import { formatCurrency, formatDateTime } from './format'
import './courierSettlement.css'

export function CourierFeeInput({ value, onChange, disabled, locked, goodsAmount, requester }: { value: string; onChange: (value: string) => void; disabled: boolean; locked: boolean; goodsAmount: number | null; requester: string }) {
  const fee = parseCourierShippingFee(value)
  return <section className="courier-fee-entry" aria-label="택배비 확인"><label>택배비 · 원 <span>필수</span><input inputMode="numeric" value={value} disabled={disabled} readOnly={locked} onChange={event => onChange(event.target.value)} placeholder="무료배송은 0을 직접 입력" aria-invalid={value !== '' && fee === null} aria-describedby="courier-fee-help" /></label><small id="courier-fee-help">0 ~ 999,999,999,999원의 정수로 입력해 주세요. 빈칸은 무료배송으로 처리되지 않습니다.</small>{value !== '' && fee === null && <p role="alert" className="form-error">택배비는 허용 범위의 0 이상 정수여야 합니다.</p>}<dl><div><dt>상품 정산금액</dt><dd>{goodsAmount == null ? '금액 확인 필요' : formatCurrency(goodsAmount)}</dd></div><div><dt>택배비</dt><dd>{fee == null ? '입력 필요' : formatCurrency(fee)}</dd></div><div><dt>담당자 이번 정산 합계</dt><dd>{fee == null || goodsAmount == null ? '확인 필요' : formatCurrency(goodsAmount + fee)}</dd></div></dl>{fee != null && <p>택배비 {formatCurrency(fee)}이 요청자 {requester}의 정산금액에 포함됩니다.</p>}<p>약국 판매금액과 약국 미수금에는 택배비를 더하지 않습니다. 최종 합계는 출고 완료 시 서버에서 확정됩니다.</p>{locked && <p>이전 처리 결과를 확인 중입니다. 동일한 금액으로 다시 시도해 주세요.</p>}</section>
}
export function CourierSettlementSummary({ settlement, requester, confirmer }: { settlement: CourierSettlement; requester: string; confirmer?: string | null }) {
  const known = settlement.shippingFeeConfirmed === true && settlement.shippingFee != null
  const amount = (value?: number | null) => value == null ? '기록 없음' : formatCurrency(value)
  return <section className="courier-settlement" aria-label="확정 담당자 정산"><h3>{requester} 담당자 정산</h3><dl><div><dt>상품 정산금액</dt><dd>{amount(settlement.goodsSettlementAmount)}</dd></div><div><dt>확정 택배비</dt><dd>{known ? amount(settlement.shippingFee) : '택배비 기록 없음'}</dd></div><div><dt>이번 담당자 정산 합계</dt><dd>{amount(settlement.representativeSettlementTotal)}</dd></div><div><dt>정산 후 담당자 누적 잔액</dt><dd>{amount(settlement.representativeBalanceAfter)}</dd></div></dl>{known ? <p>택배비 확정자: {settlement.shippingFeeConfirmedByUserName ?? confirmer ?? '확정자 정보 없음'} · {formatDateTime(settlement.shippingFeeConfirmedAt ?? null)} · 변경할 수 없음</p> : <p>과거에 택배비가 기록되지 않은 건입니다. 무료배송 0원과 구분하며 소급 청구하지 않습니다.</p>}<small>약국 판매금액·미수금과 별도입니다. 택배비는 약국에 청구하지 않습니다.</small></section>
}
