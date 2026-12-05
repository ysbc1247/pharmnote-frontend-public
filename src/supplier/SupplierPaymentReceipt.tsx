import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { SupplierPayableAccount, SupplierPayment } from '../api/types'
import { formatCurrency } from '../shared/format'
import { savedPaymentBalance, paymentMethodLabel, paymentStatusLabel, paymentTimestamp } from './supplierPaymentPresentation'
import './supplierPaymentReceipt.css'

const money = (value: number | null) => value == null ? '—' : formatCurrency(value)

/** Read-only receipt: balances describe the saved effect, never today's allocation cache. */
export function SupplierPaymentReceipt({ payment, account, companyName, timezone, admin = false, relatedPayment, actions }: {
  payment: SupplierPayment; account: SupplierPayableAccount; companyName: string; timezone: string;
  admin?: boolean; relatedPayment?: { href: string; label: string }; actions?: ReactNode;
}) {
  const correction = Boolean(payment.reversalOfSupplierPaymentId)
  const reversed = payment.status === 'reversed' && !correction
  const before = savedPaymentBalance(payment.balanceBefore)
  const after = savedPaymentBalance(payment.balanceAfter)
  const advanceBefore = savedPaymentBalance(payment.balanceBefore, true)
  const advanceAfter = savedPaymentBalance(payment.balanceAfter, true)
  const decrease = before == null || after == null ? null : Math.max(before - after, 0)
  const newAdvance = advanceBefore == null || advanceAfter == null ? null : Math.max(advanceAfter - advanceBefore, 0)
  const balanceLabel = admin ? '매입채무' : '미수금'
  return <div className="payment-receipt-stack">
    <section aria-label="수금 상세" className={`payment-receipt-card ${reversed ? 'is-reversed' : ''}`}>
      <header><h2>{payment.paymentNo || '수금번호 확인 필요'}</h2><span className={`payment-receipt-status ${correction || reversed ? 'corrected' : ''}`}>{paymentStatusLabel(payment)}</span></header>
      <div className="payment-receipt-metrics">
        <Metric label={correction ? '정정 금액' : '실제 수금액'} value={formatCurrency(payment.paymentAmount)} note={correction ? '원 수금의 반대효과 · 새 수금 아님' : '입금받은 금액'} />
        <Metric label={correction ? `정정 전 ${balanceLabel}` : `${balanceLabel} 감소액`} value={money(correction ? before : decrease)} note={correction ? '저장된 원장 잔액' : '수금 당시 총잔액 차감'} />
        <Metric label={correction ? `정정 후 ${balanceLabel}` : '신규 선수금'} value={money(correction ? after : newAdvance)} note={correction ? '저장된 원장 잔액' : '수금 당시 초과분'} />
      </div>
      <dl className="payment-receipt-facts">
        <Fact label="법인">{companyName}</Fact><Fact label="매입처">{account.supplierName ?? '이름 확인 필요'}</Fact><Fact label="담당자">{account.responsibleUserName ?? '이름 확인 필요'}</Fact>
        <Fact label={correction ? '정정 업무일' : '수금일'}>{payment.paymentDate}</Fact><Fact label="수금방법">{paymentMethodLabel(payment.paymentMethodCode)}</Fact><Fact label="입금 참조">{payment.referenceText || '—'}</Fact><Fact label="메모">{payment.memo || '—'}</Fact>
        <Fact label={`${correction ? '정정' : '수금'} 전 ${balanceLabel}`}>{money(before)}</Fact><Fact label={`${correction ? '정정' : '수금'} 후 ${balanceLabel}`}>{money(after)}</Fact><Fact label={`${correction ? '정정' : '수금'} 후 사용가능 선수금`}>{money(advanceAfter)}</Fact>
        <Fact label="처리자">{payment.recordedByUserName ?? '이름 확인 필요'}</Fact><Fact label="처리시각">{paymentTimestamp(payment.postedAt, timezone)}</Fact><Fact label="상태">{paymentStatusLabel(payment)}</Fact>
        {reversed && <><Fact label="정정자">{payment.reversedByUserName ?? '이름 확인 필요'}</Fact><Fact label="정정시각">{paymentTimestamp(payment.reversedAt, timezone)}</Fact><Fact label="정정 사유">{payment.reversalReason || '과거 정정 사유가 남아 있지 않습니다.'}</Fact><Fact label={`정정 후 ${balanceLabel}`}>{money(savedPaymentBalance(payment.reversalBalanceAfter))}</Fact><Fact label="정정 후 사용가능 선수금">{money(savedPaymentBalance(payment.reversalBalanceAfter, true))}</Fact></>}
        {relatedPayment && <Fact label={correction ? '원 수금' : '정정 기록'}><Link to={relatedPayment.href}>{relatedPayment.label}</Link></Fact>}
      </dl>
    </section>
    {(before == null || after == null) && <p className="payment-receipt-note">과거 수금의 당시 잔액 기록이 없습니다. 현재 잔액으로 대신 표시하지 않습니다.</p>}
    <p className="payment-receipt-note">수금은 담당자 총잔액에 반영됩니다. 매입건별 배분 관계는 표시하지 않습니다. {admin ? '잘못된 수금은 원 기록을 보존하고 별도 정정 기록을 추가합니다.' : '이 화면에서 수정·삭제·취소할 수 없습니다. 정정이 필요하면 관리자에게 요청해 주세요.'}</p>
    {(reversed || correction) && <p className="payment-receipt-note correction">원 수금 기록은 보존되며 반대효과가 별도 원장으로 반영되었습니다. 이후 거래를 포함한 현재 잔액과 당시 잔액은 다를 수 있습니다.</p>}
    {actions}
  </div>
}

function Fact({ label, children }: { label: string; children: ReactNode }) { return <div><dt>{label}</dt><dd>{children}</dd></div> }
function Metric({ label, value, note }: { label: string; value: string; note: string }) { return <div><span>{label}</span><strong>{value}</strong><small>{note}</small></div> }
