import { useState } from 'react'
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom'
import type { SupplierPayableAccount, SupplierPayment } from '../api/types'
import { useApiPagedQuery } from '../api/useApiPagedQuery'
import { useAuth } from '../auth/authContextState'
import { formatCurrency } from '../shared/format'
import { ListPagination } from '../shared/ListPagination'
import { PageHeader } from '../shared/PageHeader'
import { QueryState } from '../shared/QueryState'
import { SupplierPaymentReceipt } from './SupplierPaymentReceipt'
import { SupplierPaymentReversalDialog } from './SupplierPaymentReversalDialog'
import { SupplierPaymentsTable } from './SupplierPaymentsTable'

const base = '/admin/suppliers/payables'

export function AdminSupplierPayablesPage() {
  const { hasRole, requestContext, session } = useAuth()
  const { payableAccountId, paymentId } = useParams()
  if (!hasRole('admin')) return <Navigate replace to="/dashboard" />
  return <AdminPayableWorkspace key={`${requestContext?.tenantSubdomain}:${session?.user.id}:${payableAccountId ?? ''}:${paymentId ?? ''}`} payableAccountId={payableAccountId} paymentId={paymentId} />
}

function AdminPayableWorkspace({ payableAccountId, paymentId }: { payableAccountId?: string; paymentId?: string }) {
  const { session } = useAuth()
  const [searchParams, setSearchParams] = useSearchParams()
  const [page, setPage] = useState(1)
  const [correction, setCorrection] = useState<{ account: SupplierPayableAccount; payment: SupplierPayment } | null>(null)
  const accounts = useApiPagedQuery<SupplierPayableAccount>('/api/v1/supplier-payables')
  const payments = useApiPagedQuery<SupplierPayment>(payableAccountId ? `/api/v1/supplier-payables/${encodeURIComponent(payableAccountId)}/payments` : null)
  const account = accounts.data?.find(row => row.id === payableAccountId)
  const payment = payments.data?.find(row => row.id === paymentId)
  const needle = (searchParams.get('q') ?? '').trim().toLocaleLowerCase('ko-KR')
  const filtered = (accounts.data ?? []).filter(row => !needle || `${row.supplierName ?? ''} ${row.responsibleUserName ?? ''}`.toLocaleLowerCase('ko-KR').includes(needle))
  const currentPage = Math.min(page, Math.max(1, Math.ceil(filtered.length / 10)))
  const loading = accounts.loading || Boolean(payableAccountId && payments.loading)
  const error = accounts.error ?? payments.error
  const reload = async () => { await Promise.all([accounts.reload(), payments.reload()]) }
  const related = payments.data?.find(row => row.id === (payment?.reversalOfSupplierPaymentId ?? payment?.reversalSupplierPaymentId))
  return <main className="page"><PageHeader eyebrow="매입처 정산" title={paymentId ? '수금 기록 상세' : payableAccountId ? `${account?.responsibleUserName ?? '담당자'} 매입채무` : '매입처별 매입채무'} description="매입처·담당자별 잔액과 수금 기록을 조회하고, 잘못된 수금은 사유를 남겨 정정합니다." />
    <Link className="payment-receipt-link" to={paymentId ? `${base}/${payableAccountId}` : payableAccountId ? base : '/admin/suppliers'}>← {paymentId ? '담당자 내역' : payableAccountId ? '매입채무 목록' : '매입처 관리'}</Link>
    <QueryState loading={loading} error={error} correlationId={accounts.correlationId ?? payments.correlationId} onRetry={() => void reload()} empty={!loading && !error && Boolean(payableAccountId && (!account || (paymentId && !payment)))} emptyTitle="선택한 정산 기록을 찾을 수 없습니다." emptyDescription="목록에서 기록을 다시 선택해 주세요." />
    {!loading && !error && !payableAccountId && <><div className="payment-admin-filters"><input aria-label="매입처·담당자 검색" placeholder="매입처명 또는 담당자명 검색" type="search" value={searchParams.get('q') ?? ''} onChange={event => { setSearchParams(event.target.value ? { q: event.target.value } : {}); setPage(1) }} /></div><section className="panel table-panel"><div className="table-scroll"><table aria-label="매입처별 매입채무"><thead><tr><th>매입처</th><th>담당자</th><th>현재 매입채무</th><th>사용가능 선수금</th><th>내역</th></tr></thead><tbody>{filtered.slice((currentPage - 1) * 10, currentPage * 10).map(row => <tr key={row.id}><td>{row.supplierName ?? '이름 확인 필요'}</td><td>{row.responsibleUserName ?? '이름 확인 필요'}</td><td>{formatCurrency(row.currentReceivableAmount)}</td><td>{formatCurrency(row.availableAdvanceAmount)}</td><td><Link className="payment-receipt-link" to={`${base}/${encodeURIComponent(row.id)}`}>수금내역</Link></td></tr>)}</tbody></table></div><QueryState loading={false} error={null} empty={!filtered.length} emptyTitle="정산 계정이 없습니다." /><ListPagination label="매입채무 목록 페이지" count={filtered.length} page={currentPage} pageSize={10} onChange={setPage} /></section></>}
    {!loading && !error && account && !paymentId && <><div className="payment-receipt-metrics"><div><span>매입처 · 담당자</span><strong>{account.supplierName} · {account.responsibleUserName}</strong></div><div><span>현재 매입채무</span><strong>{formatCurrency(account.currentReceivableAmount)}</strong></div><div><span>사용가능 선수금</span><strong>{formatCurrency(account.availableAdvanceAmount)}</strong></div></div><SupplierPaymentsTable payments={payments.data ?? []} receiptPath={id => `${base}/${encodeURIComponent(account.id)}/payments/${encodeURIComponent(id)}`} /></>}
    {!loading && !error && account && payment && <SupplierPaymentReceipt admin account={account} payment={payment} companyName={session?.tenant.name ?? '소속 회사'} timezone={session?.tenant.timezone ?? 'Asia/Seoul'} relatedPayment={related ? { href: `${base}/${encodeURIComponent(account.id)}/payments/${encodeURIComponent(related.id)}`, label: related.paymentNo } : undefined} actions={payment.status === 'posted' && !payment.reversalOfSupplierPaymentId ? <div className="payment-admin-actions"><button className="danger-button" onClick={() => setCorrection({ account, payment })} type="button">관리자 수금 정정</button></div> : undefined} />}
    {correction && <SupplierPaymentReversalDialog account={correction.account} payment={correction.payment} onClose={() => { setCorrection(null); void reload() }} onSaved={reload} />}
  </main>
}
