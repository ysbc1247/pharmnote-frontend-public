import { Link, Navigate, useParams } from 'react-router-dom'
import type { SupplierPayableAccount, SupplierPayment } from '../api/types'
import { useApiPagedQuery } from '../api/useApiPagedQuery'
import { useAuth } from '../auth/authContextState'
import { QueryState } from '../shared/QueryState'
import { SupplierTopbar } from './SupplierShell'
import { SupplierPaymentReceipt } from './SupplierPaymentReceipt'

export function SupplierPaymentReceiptPage() {
  const { payableAccountId = '', paymentId = '' } = useParams()
  const { hasRole } = useAuth()
  if (!hasRole('supplier')) return <Navigate replace to="/dashboard" />
  return <ReceiptWorkspace payableAccountId={payableAccountId} paymentId={paymentId} />
}

function ReceiptWorkspace({ payableAccountId, paymentId }: { payableAccountId: string; paymentId: string }) {
  const { session } = useAuth()
  const accounts = useApiPagedQuery<SupplierPayableAccount>('/api/v1/supplier-payables')
  const payments = useApiPagedQuery<SupplierPayment>(`/api/v1/supplier-payables/${encodeURIComponent(payableAccountId)}/payments`)
  const loading = accounts.loading || payments.loading
  const error = accounts.error ?? payments.error
  const account = accounts.data?.find(row => row.id === payableAccountId)
  const payment = payments.data?.find(row => row.id === paymentId)
  const relatedId = payment?.reversalOfSupplierPaymentId ?? payment?.reversalSupplierPaymentId
  const related = payments.data?.find(row => row.id === relatedId)
  const back = `/supplier-receivables/${encodeURIComponent(payableAccountId)}?tab=payments`
  return <main className="supplier-page"><SupplierTopbar title={payment?.paymentNo ?? '수금 상세'} subtitle={`${account?.responsibleUserName ?? '담당자'} · 수금 기록`} /><div className="supplier-page-body">
    <Link className="payment-receipt-link" to={back}>← 담당자 내역으로 돌아가기</Link>
    <QueryState loading={loading} error={error} correlationId={accounts.correlationId ?? payments.correlationId} onRetry={() => { void accounts.reload(); void payments.reload() }} empty={!account || !payment} emptyTitle="수금 기록을 찾을 수 없습니다." emptyDescription="담당자 내역으로 돌아가 수금 기록을 다시 선택해 주세요." />
    {!loading && !error && account && payment && <SupplierPaymentReceipt payment={payment} account={account} companyName={session?.tenant.name ?? '소속 회사'} timezone={session?.tenant.timezone ?? 'Asia/Seoul'} relatedPayment={related ? { href: `/supplier-receivables/${encodeURIComponent(payableAccountId)}/payments/${encodeURIComponent(related.id)}`, label: related.paymentNo } : undefined} />}
  </div></main>
}
