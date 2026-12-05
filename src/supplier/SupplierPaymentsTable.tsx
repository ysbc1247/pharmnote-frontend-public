import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { SupplierPayment } from '../api/types'
import { formatCurrency } from '../shared/format'
import { ListPagination } from '../shared/ListPagination'
import { paymentMethodLabel, paymentStatusLabel, savedPaymentBalance } from './supplierPaymentPresentation'

export function SupplierPaymentsTable({ payments, receiptPath }: { payments: SupplierPayment[]; receiptPath: (paymentId: string) => string }) {
  const [page, setPage] = useState(1)
  const currentPage = Math.min(page, Math.max(1, Math.ceil(payments.length / 10)))
  if (!payments.length) return <p className="payment-receipt-note">아직 수금내역이 없습니다.</p>
  return <section className="supplier-table-card payment-receipt-table"><div className="supplier-table-scroll"><table aria-label="수금내역"><thead><tr><th>수금일 · 번호</th><th className="right">수금액 · 정정액</th><th>방법 · 참조</th><th>처리자</th><th>상태</th><th className="right">당시 처리 후 선수금</th><th>상세</th></tr></thead><tbody>{payments.slice((currentPage - 1) * 10, currentPage * 10).map(payment => {
    const advance = savedPaymentBalance(payment.balanceAfter, true)
    const correction = Boolean(payment.reversalOfSupplierPaymentId)
    return <tr className={payment.status === 'reversed' && !correction ? 'reversed' : ''} key={payment.id}><td><strong>{payment.paymentNo}</strong><small>{payment.paymentDate}</small></td><td className="right tabular"><strong>{correction ? '+ ' : '− '}{formatCurrency(payment.paymentAmount)}</strong>{correction && <small>새 수금 아님</small>}</td><td>{paymentMethodLabel(payment.paymentMethodCode)}<small>{payment.referenceText || '—'}</small></td><td>{payment.recordedByUserName ?? '이름 확인 필요'}</td><td>{paymentStatusLabel(payment)}</td><td className="right tabular">{advance == null ? '—' : formatCurrency(advance)}</td><td><Link className="payment-receipt-link" to={receiptPath(payment.id)}>수금 상세</Link></td></tr>
  })}</tbody></table></div><ListPagination count={payments.length} label="수금내역 페이지" onChange={setPage} page={currentPage} pageSize={10} /></section>
}
