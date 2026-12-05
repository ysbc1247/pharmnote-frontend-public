import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { PurchaseRequest, PurchaseRequestStatus } from '../../api/types'
import { useApiPagedQuery } from '../../api/useApiPagedQuery'
import { PageHeader } from '../../shared/PageHeader'
import { QueryState } from '../../shared/QueryState'
import { StatusBadge } from '../../shared/StatusBadge'
import { formatCurrency, formatDateTime, formatNumber } from '../../shared/format'
import {
  purchaseRequestStatusLabels,
  purchaseRequestSummary,
} from './purchaseRequestPresentation'

const workflowStatuses: PurchaseRequestStatus[] = [
  'submitted',
  'supplier_reviewing',
  'returned',
  'completed',
]

export function PurchaseRequestsPage() {
  const navigate = useNavigate()
  const requestsQuery = useApiPagedQuery<PurchaseRequest>(
    '/api/v1/purchase-requests?page=0&size=100',
  )
  const [status, setStatus] = useState<PurchaseRequestStatus | 'all'>('all')
  const [search, setSearch] = useState('')
  const requests = useMemo(() => requestsQuery.data ?? [], [requestsQuery.data])
  const normalizedSearch = search.trim().toLocaleLowerCase('ko-KR')
  const filteredRequests = useMemo(() => requests.filter((request) => {
    if (status !== 'all' && request.status !== status) return false
    if (!normalizedSearch) return true
    return [
      request.requestNo,
      request.supplierName,
      request.requesterName,
      request.destinationStockLocationName,
    ]
      .filter(Boolean)
      .some((value) => value?.toLocaleLowerCase('ko-KR').includes(normalizedSearch))
  }), [normalizedSearch, requests, status])

  return (
    <main className="page purchase-request-page">
      <PageHeader
        eyebrow="매입처 출고 현황"
        title="출고 요청 조회"
        description="담당자가 매입처로 보낸 출고 요청과 처리 상태를 조회합니다."
        meta={<span>관리자 화면에서는 요청을 처리하거나 변경할 수 없습니다.</span>}
      />

      <section aria-label="출고 요청 상태 요약" className="purchase-request-metrics">
        {workflowStatuses.map((item) => (
          <button
            className={`purchase-request-metric ${status === item ? 'active' : ''}`}
            key={item}
            onClick={() => setStatus(status === item ? 'all' : item)}
            type="button"
          >
            <span>{purchaseRequestStatusLabels[item]}</span>
            <strong>{formatNumber(requests.filter((request) => request.status === item).length)}</strong>
            <small>{metricDescription(item)}</small>
          </button>
        ))}
      </section>

      <section className="panel purchase-request-list-panel">
        <header className="purchase-request-toolbar">
          <div>
            <strong>요청 목록</strong>
            <span>{formatNumber(filteredRequests.length)}건</span>
          </div>
          <div className="purchase-request-filters">
            <label>
              <span>상태</span>
              <select
                aria-label="출고 요청 상태"
                onChange={(event) => setStatus(event.target.value as PurchaseRequestStatus | 'all')}
                value={status}
              >
                <option value="all">전체 상태</option>
                {workflowStatuses.map((item) => (
                  <option key={item} value={item}>{purchaseRequestStatusLabels[item]}</option>
                ))}
              </select>
            </label>
            <label className="purchase-request-search">
              <span>검색</span>
              <input
                aria-label="출고 요청 검색"
                onChange={(event) => setSearch(event.target.value)}
                placeholder="매입처, 담당자, 요청번호, 입고 위치"
                type="search"
                value={search}
              />
            </label>
          </div>
        </header>

        <QueryState
          correlationId={requestsQuery.correlationId}
          empty={!requestsQuery.loading && !requestsQuery.error && filteredRequests.length === 0}
          emptyDescription={normalizedSearch || status !== 'all' ? '검색어나 상태 조건을 바꿔 보세요.' : '담당자가 요청을 보내면 여기에 표시됩니다.'}
          emptyTitle={normalizedSearch || status !== 'all' ? '조건에 맞는 요청이 없습니다.' : '도착한 출고 요청이 없습니다.'}
          error={requestsQuery.error}
          loading={requestsQuery.loading}
          onRetry={() => void requestsQuery.reload()}
          variant={normalizedSearch || status !== 'all' ? 'no-results' : 'default'}
        />

        {!requestsQuery.loading && !requestsQuery.error && filteredRequests.length > 0 && (
          <div className="purchase-request-table-scroll">
            <table>
              <thead>
                <tr>
                  <th>매입처</th>
                  <th>담당자</th>
                  <th>요청 시각</th>
                  <th className="numeric">전체 품목</th>
                  <th className="numeric">매입</th>
                  <th className="numeric">반품</th>
                  <th className="numeric">차량 순변동</th>
                  <th className="numeric">순매입금액</th>
                  <th>상태</th>
                  <th><span className="sr-only">작업</span></th>
                </tr>
              </thead>
              <tbody>
                {filteredRequests.map((request) => {
                  const summary = purchaseRequestSummary(request)
                  return <tr key={request.id}>
                    <td><strong>{request.supplierName ?? '매입처 미지정'}</strong></td>
                    <td><strong>{request.requesterName ?? '담당자 미지정'}</strong><small>{request.requestNo} · {request.destinationStockLocationName ?? '입고 위치 미지정'}</small></td>
                    <td>{formatDateTime(request.lastSubmittedAt ?? request.submittedAt)}<small>재요청 {request.revisionNo}회</small></td>
                    <td className="numeric strong">{formatNumber(summary.totalItemCount)}품목</td>
                    <td className="numeric"><strong>매입 {formatNumber(summary.purchaseBaseQuantity)}개</strong><small>{formatNumber(summary.purchaseItemCount)}품목 · {formatCurrency(summary.grossPurchaseAmount)}</small></td>
                    <td className="numeric purchase-return-value"><strong>반품 {formatNumber(summary.returnBaseQuantity)}개</strong><small>{formatNumber(summary.returnItemCount)}품목 · − {formatCurrency(summary.returnAmount)}</small></td>
                    <td className={`numeric strong ${summary.netVehicleStockChangeBaseQuantity < 0 ? 'purchase-return-value' : 'purchase-stock-positive'}`}>{summary.netVehicleStockChangeBaseQuantity >= 0 ? '+' : '−'}{formatNumber(Math.abs(summary.netVehicleStockChangeBaseQuantity))}개</td>
                    <td className="numeric strong purchase-net-amount">{formatCurrency(summary.netPurchaseAmount)}</td>
                    <td><StatusBadge status={request.status} /></td>
                    <td className="request-row-action">
                      <button
                        aria-label={`${request.requesterName ?? '담당자'} 출고 요청 상세 보기`}
                        className="secondary-button"
                        onClick={() => navigate(`/purchase-requests/${request.id}`)}
                        type="button"
                      >
                        상세 보기
                      </button>
                    </td>
                  </tr>
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  )
}

function metricDescription(status: PurchaseRequestStatus) {
  if (status === 'submitted') return '매입처 확인 대기'
  if (status === 'supplier_reviewing') return '매입처 검토 중'
  if (status === 'returned') return '담당자 수정 대기'
  return '출고와 매입 반영 완료'
}
