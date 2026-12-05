import { useMemo } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/authContextState'
import { businessDate, inRequestPeriod, requestPeriod } from './requestPeriod'
import type { PurchaseRequest, PurchaseRequestStatus } from '../api/types'
import { useApiPagedQuery } from '../api/useApiPagedQuery'
import { QueryState } from '../shared/QueryState'
import { formatCurrency, formatDateTime, formatNumber } from '../shared/format'
import { SupplierStatus, SupplierTopbar } from './SupplierShell'

const filters: Array<{ label: string; value: PurchaseRequestStatus | 'all' }> = [
  { label: '전체', value: 'all' },
  { label: '확인 대기', value: 'submitted' },
  { label: '확인 중', value: 'supplier_reviewing' },
  { label: '반송', value: 'returned' },
  { label: '출고완료', value: 'completed' },
]

export function SupplierPurchaseRequestsPage() {
  const navigate = useNavigate()
  const query = useApiPagedQuery<PurchaseRequest>('/api/v1/purchase-requests?page=0&size=100')
  const { session } = useAuth()
  const [params, setParams] = useSearchParams()
  const filter = params.get('status') ?? 'all'
  const search = params.get('search') ?? ''
  const period = requestPeriod(params.get('period'), '30')
  const timeZone = session?.tenant.timezone ?? 'Asia/Seoul'
  const changeFilter = (name: string, value: string) => setParams((current) => { const next = new URLSearchParams(current); next.set(name, value); return next })
  const requests = useMemo(() => query.data ?? [], [query.data])
  const visible = useMemo(() => requests.filter((request) => {
    if (!inRequestPeriod(request.lastSubmittedAt ?? request.submittedAt, period, timeZone)) return false
    if (filter !== 'all' && request.status !== filter) return false
    const needle = search.trim().toLocaleLowerCase('ko-KR')
    if (!needle) return true
    return [request.requestNo, request.requesterName, request.destinationStockLocationName]
      .filter(Boolean)
      .some((value) => value?.toLocaleLowerCase('ko-KR').includes(needle))
  }), [filter, period, requests, search, timeZone])
  const metric = (status: PurchaseRequestStatus) => requests.filter((request) => request.status === status && (status !== 'completed' || Boolean(request.completedAt && businessDate(request.completedAt, timeZone) === businessDate(new Date(), timeZone)))).length

  return (
    <main className="supplier-page">
      <SupplierTopbar subtitle="영업담당자가 보낸 차량 입고 요청" title="출고요청" />
      <div className="supplier-page-body">
        <section aria-label="출고요청 상태 요약" className="supplier-metrics">
          <Metric label="확인 대기" tone="wait" value={metric('submitted')} />
          <Metric label="확인 중" tone="checking" value={metric('supplier_reviewing')} />
          <Metric label="반송" tone="returned" value={metric('returned')} />
          <Metric label="오늘 출고완료" tone="done" value={metric('completed')} />
        </section>
        <section className="supplier-toolbar">
          <div className="supplier-filter-chips">
            {filters.map((item) => <button className={filter === item.value ? 'active' : ''} key={item.value} onClick={() => changeFilter('status', item.value)} type="button">{item.label}</button>)}
          </div>
          <div className="supplier-search-row">
            <label><span aria-hidden="true">⌕</span><input aria-label="출고요청 검색" onChange={(event) => changeFilter('search', event.target.value)} placeholder="요청번호 · 담당자 검색" type="search" value={search} /></label>
            <select aria-label="출고요청 기간" onChange={(event) => changeFilter('period', event.target.value)} value={period}><option value="7">최근 7일</option><option value="30">최근 30일</option><option value="90">최근 90일</option><option value="all">전체 기간</option></select>
          </div>
        </section>
        <QueryState
          correlationId={query.correlationId}
          empty={!query.loading && !query.error && visible.length === 0}
          emptyDescription="영업담당자가 차량 입고 요청을 보내면 여기에 표시됩니다."
          emptyTitle="접수된 출고요청이 없습니다"
          error={query.error}
          loading={query.loading}
          onRetry={() => void query.reload()}
        />
        {!query.loading && !query.error && visible.length > 0 && (
          <section className="supplier-table-card">
            <div className="supplier-table-scroll">
              <table>
                <thead><tr><th>요청번호 · 유형</th><th>담당자 · 소속</th><th>요청일시</th><th className="right">매입 품목</th><th className="right">반품 품목</th><th className="right">매입 낱개</th><th className="right">반품 낱개</th><th className="right">순매입금액</th><th>상태</th><th /></tr></thead>
                <tbody>{visible.map((request) => {
                  const adjusted = request.priceAdjustments.filter((item) => item.appliedToRequest).length
                  const purchaseLines = request.lines.filter((line) => line.lineAction === 'purchase')
                  const returnLines = request.lines.filter((line) => line.lineAction === 'return')
                  const purchaseQuantity = purchaseLines.reduce((sum, line) => sum + line.chargeableBaseQuantity, 0)
                  const returnQuantity = returnLines.reduce((sum, line) => sum + line.chargeableBaseQuantity, 0)
                  const netAmount = request.status === 'completed'
                    ? (request.supplierFinalGrossPurchaseAmount ?? request.requestedGrossPurchaseAmount) - (request.supplierFinalReturnAmount ?? request.requestedReturnAmount)
                    : request.requestedGrossPurchaseAmount - request.requestedReturnAmount
                  return <tr key={request.id}>
                    <td><strong className="supplier-number">{request.requestNo}</strong><span className="supplier-type-badge vehicle">차량입고</span></td>
                    <td><strong>{request.requesterName ?? '담당자 미지정'}</strong><small>{request.destinationStockLocationName ?? '차량 위치 미지정'}</small></td>
                    <td className="muted tabular">{formatDateTime(request.lastSubmittedAt ?? request.submittedAt)}</td>
                    <td className="right tabular">{formatNumber(purchaseLines.length)}</td>
                    <td className="right tabular return-value">{returnLines.length ? formatNumber(returnLines.length) : '—'}</td>
                    <td className="right tabular strong">{formatNumber(purchaseQuantity)}</td>
                    <td className="right tabular return-value">{returnQuantity ? formatNumber(returnQuantity) : '—'}</td>
                    <td className="right tabular"><strong>{formatCurrency(netAmount)}</strong>{returnLines.length > 0 && <small className="return-badge">반품 포함</small>}{adjusted > 0 && <small className="adjusted">단가 수정 {adjusted}건</small>}</td>
                    <td><SupplierStatus status={request.status} /></td>
                    <td className="right"><button className={request.status === 'submitted' ? 'supplier-primary small' : 'supplier-secondary small'} onClick={() => navigate(`/purchase-requests/${request.id}`)} type="button">{request.status === 'submitted' ? '요청 보기' : request.status === 'supplier_reviewing' ? '이어서 확인' : '상세 보기'}</button></td>
                  </tr>
                })}</tbody>
              </table>
            </div>
          </section>
        )}
        <p className="supplier-info-note">이 목록에는 <b>우리 매입처로 보낸 차량 입고 요청</b>만 표시됩니다. 매입·반품은 한 요청에서 전량 함께 확정되며, 금액은 <b>매입금액 − 반품금액</b>인 순매입금액입니다.</p>
      </div>
    </main>
  )
}

export function Metric({ label, tone, value }: { label: string; tone: string; value: number }) {
  return <div className="supplier-metric"><span>{label}</span><div><strong className={tone}>{formatNumber(value)}</strong><small>건</small></div><i className={tone} /></div>
}
