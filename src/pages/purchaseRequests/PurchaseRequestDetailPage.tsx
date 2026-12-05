import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import type { PurchaseRequest } from '../../api/types'
import { useApiQuery } from '../../api/useApiQuery'
import { PageHeader } from '../../shared/PageHeader'
import { QueryState } from '../../shared/QueryState'
import { StatusBadge } from '../../shared/StatusBadge'
import { formatCurrency, formatDateTime, formatNumber } from '../../shared/format'
import { PurchaseRequestHistoryPanel } from '../../purchase/PurchaseRequestHistoryPanel'
import { formatPurchaseUnitPrice } from '../../purchase/purchaseFormatting'
import {
  packQuantityLabel,
  purchaseRequestSummary,
  returnLineReasonLabel,
} from './purchaseRequestPresentation'

export function PurchaseRequestDetailPage() {
  const { requestId } = useParams()
  const navigate = useNavigate()
  const requestQuery = useApiQuery<PurchaseRequest>(
    requestId ? `/api/v1/purchase-requests/${encodeURIComponent(requestId)}` : null,
  )
  const request = requestQuery.data
  const [pageSize, setPageSize] = useState(10)
  const [page, setPage] = useState(0)

  useEffect(() => setPage(0), [requestId])

  const totalPages = Math.max(1, Math.ceil((request?.lines.length ?? 0) / pageSize))
  const visibleLines = useMemo(
    () => request?.lines.slice(page * pageSize, page * pageSize + pageSize) ?? [],
    [page, pageSize, request?.lines],
  )

  useEffect(() => {
    if (page >= totalPages) setPage(totalPages - 1)
  }, [page, totalPages])

  if (!requestId) {
    return <main className="page"><QueryState error="요청 식별자가 없습니다." loading={false} variant="no-results" /></main>
  }

  if (!request && (requestQuery.loading || requestQuery.error)) {
    return (
      <main className="page">
        <QueryState
          correlationId={requestQuery.correlationId}
          error={requestQuery.error}
          loading={requestQuery.loading}
          onRetry={() => void requestQuery.reload()}
        />
      </main>
    )
  }

  if (!request) return null

  const summary = purchaseRequestSummary(request)
  const adjustmentCount = request.priceAdjustments.filter((adjustment) => adjustment.appliedToRequest).length

  return (
    <main className="page purchase-request-page purchase-request-detail-page">
      <PageHeader
        eyebrow="출고 요청 조회"
        title={`${request.supplierName ?? '매입처 미지정'} 출고 요청`}
        description="담당자가 매입처로 보낸 요청의 상품, 수량, 단가, 처리 상태를 조회합니다. 검토와 출고 처리는 요청을 받은 매입처에서 진행합니다."
        meta={
          <>
            <StatusBadge status={request.status} />
            <span>요청 담당자 {request.requesterName ?? '미지정'}</span>
            <span>재요청 {request.revisionNo}회</span>
            <span>마지막 요청 {formatDateTime(request.lastSubmittedAt ?? request.submittedAt)}</span>
          </>
        }
        actions={
          <div className="purchase-detail-header-actions">
            <button className="secondary-button" onClick={() => navigate('/purchase-requests')} type="button">목록으로</button>
            {request.status !== 'draft' && (
              <button className="secondary-button" onClick={() => navigate(`/purchase-requests/${request.id}/statement`)} type="button">
                거래명세서 보기
              </button>
            )}
          </div>
        }
      />

      <section aria-label="요청 요약" className="purchase-request-detail-summary">
        <div><span>요청 매입처</span><strong>{request.supplierName ?? '미지정'}</strong><small>{request.destinationStockLocationName ?? '입고 위치 미지정'}</small></div>
        <div><span>매입</span><strong>{formatNumber(summary.purchaseItemCount)}품목 · {formatNumber(summary.purchaseBaseQuantity)}개</strong><small>{formatCurrency(summary.grossPurchaseAmount)}</small></div>
        <div className="return"><span>반품</span><strong>{formatNumber(summary.returnItemCount)}품목 · {formatNumber(summary.returnBaseQuantity)}개</strong><small>− {formatCurrency(summary.returnAmount)}</small></div>
        <div className="amount"><span>{request.status === 'completed' ? '확정 순매입금액' : '현재 순매입금액'}</span><strong>{formatCurrency(summary.netPurchaseAmount)}</strong><small>차량 {summary.netVehicleStockChangeBaseQuantity >= 0 ? '+' : '−'}{formatNumber(Math.abs(summary.netVehicleStockChangeBaseQuantity))}개 · 단가수정 {adjustmentCount}건</small></div>
      </section>

      {request.status === 'returned' && (
        <section className="purchase-request-return-notice">
          <div><strong>담당자 수정 대기</strong><span>수정 후 같은 요청을 다시 제출할 수 있습니다.</span></div>
          <p>{request.returnMemo ?? '반려 메모가 없습니다.'}</p>
        </section>
      )}
      {request.status === 'completed' && (
        <section className="purchase-request-complete-notice">
          <div><strong>출고와 매입 반영 완료</strong><span>{formatDateTime(request.completedAt)}</span></div>
          <p>차량 재고, 매입원가, 매입처 미지급금, 최종 거래명세서가 하나의 작업으로 확정되었습니다.</p>
        </section>
      )}

      <section className="panel purchase-request-lines-panel">
        <header className="purchase-request-lines-header">
          <div>
            <span className="eyebrow">요청 품목</span>
            <h2>상품 및 수량</h2>
            <p>매입과 반품의 포장수량, 차량변동, 단가, 순액을 같은 기준으로 표시합니다.</p>
          </div>
          <label>
            <span>페이지당</span>
            <select
              aria-label="페이지당 품목 수"
              onChange={(event) => { setPageSize(Number(event.target.value)); setPage(0) }}
              value={pageSize}
            >
              <option value="10">10개</option>
              <option value="20">20개</option>
              <option value="50">50개</option>
            </select>
          </label>
        </header>
        <div className="purchase-request-table-scroll">
          <table>
            <thead>
              <tr>
                <th>구분</th>
                <th>상품·규격</th>
                <th>포장입력·낱개</th>
                <th className="numeric">차량변동</th>
                <th className="numeric">기본단위 단가</th>
                <th className="numeric">금액</th>
                <th>반품사유</th>
              </tr>
            </thead>
            <tbody>
              {visibleLines.map((line) => {
                const priceChanged = line.confirmedPurchaseBaseUnitPriceSnapshot !== line.requestedPurchaseBaseUnitPriceSnapshot
                const isReturn = line.lineAction === 'return'
                const stockChange = isReturn
                  ? -line.chargeableBaseQuantity
                  : line.receivedBaseQuantity
                return (
                  <tr className={isReturn ? 'purchase-request-return-line' : undefined} key={line.id}>
                    <td><span className={`purchase-line-action ${isReturn ? 'return' : 'purchase'}`}>{isReturn ? '반품' : '매입'}</span></td>
                    <td><strong>{line.productName ?? line.productFamilyName ?? '상품명 없음'}</strong><small>{line.productVariantName ?? '기본 종류'} · {line.productVariantSpecification ?? line.productCode ?? '규격 정보 없음'}</small></td>
                    <td><strong>{packQuantityLabel(line.chargeableEnteredQuantity, line.chargeablePackUnitName, line.chargeableBaseQuantity, line.chargeableUnitCodeSnapshot)}</strong>{line.bonusBaseQuantity > 0 && <small>무상 +{formatNumber(line.bonusBaseQuantity)} {line.bonusUnitCodeSnapshot ?? line.chargeableUnitCodeSnapshot}</small>}</td>
                    <td className={`numeric strong ${stockChange < 0 ? 'purchase-return-value' : 'purchase-stock-positive'}`}>{stockChange >= 0 ? '+' : '−'}{formatNumber(Math.abs(stockChange))}개</td>
                    <td className="numeric">
                      {priceChanged && <small className="previous-price">요청 {formatPurchaseUnitPrice(line.requestedPurchaseBaseUnitPriceSnapshot)}</small>}
                      <strong>{formatPurchaseUnitPrice(line.confirmedPurchaseBaseUnitPriceSnapshot)}</strong>
                      <small>/ {line.chargeableUnitCodeSnapshot}</small>
                    </td>
                    <td className={`numeric strong ${isReturn ? 'purchase-return-value' : ''}`}>{isReturn ? '− ' : ''}{formatCurrency(Math.abs(line.signedFinalPurchaseAmount))}</td>
                    <td>{isReturn ? <><strong>{returnLineReasonLabel(line.lineReturnReasonCode)}</strong><small>{line.lineReturnMemo ?? '추가 메모 없음'}</small></> : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        <footer className="purchase-request-pagination">
          <span>전체 {formatNumber(request.lines.length)}개 중 {formatNumber(page * pageSize + 1)}–{formatNumber(Math.min((page + 1) * pageSize, request.lines.length))}</span>
          <div>
            <button className="secondary-button" disabled={page === 0} onClick={() => setPage((value) => value - 1)} type="button">이전</button>
            <span>{page + 1} / {totalPages}</span>
            <button className="secondary-button" disabled={page + 1 >= totalPages} onClick={() => setPage((value) => value + 1)} type="button">다음</button>
          </div>
        </footer>
      </section>

      <PurchaseRequestHistoryPanel requestId={request.id} version={request.versionToken} />
      <section className="purchase-request-total-bar">
        <div>
          <span>{request.status === 'completed' ? '확정 순매입금액' : '현재 순매입금액'}</span>
          <strong>{formatCurrency(summary.netPurchaseAmount)}</strong>
          <small>매입 {formatCurrency(summary.grossPurchaseAmount)} − 반품 {formatCurrency(summary.returnAmount)} · 차량 {summary.netVehicleStockChangeBaseQuantity >= 0 ? '+' : '−'}{formatNumber(Math.abs(summary.netVehicleStockChangeBaseQuantity))}개</small>
        </div>
        <div className="purchase-request-actions">
          <span className="purchase-request-action-help">관리자 화면은 조회 전용입니다. 검토와 출고 처리는 요청을 받은 매입처에서 진행합니다.</span>
        </div>
      </section>
    </main>
  )
}
