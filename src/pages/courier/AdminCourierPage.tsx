import { courierCompletionRolledBack } from '../../shared/courierCompletionRetry'
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { api, ApiError } from '../../api/client'
import type { AdminCourierOverview, AdminCourierRequest } from '../../api/adminCourier'
import { parseCourierShippingFee, type CourierCompletionCommand, type CourierCompletionResult } from '../../api/courierSettlement'
import { CourierFeeInput, CourierSettlementSummary } from '../../shared/CourierSettlement'
import type { Account, AdminUser, CourierRequest, PurchaseStatement } from '../../api/types'
import { useApiQuery } from '../../api/useApiQuery'
import { useApiPagedQuery } from '../../api/useApiPagedQuery'
import { useAuth } from '../../auth/authContextState'
import { PageHeader } from '../../shared/PageHeader'
import { QueryState } from '../../shared/QueryState'
import { displayCourierRequestNumber } from '../../shared/courierRequestNumber'
import { CourierPriceReviewNotice } from '../../shared/CourierPriceReviewNotice'
import { courierPriceReviewRequired, courierLineAmount, formatCourierUnitPrice } from '../../shared/courierPrice'
import { formatCurrency } from '../../shared/format'
import { useDialogFocus } from '../../shared/useDialogFocus'
import './adminCourier.css'

const PAGE_SIZE = 20

export function AdminCourierPage() {
  const { session, requestContext } = useAuth()
  const { requestId } = useParams()
  return <AdminCourierWorkspace key={`${requestContext?.tenantSubdomain}:${session?.user.id}:${requestId ?? 'list'}`} />
}

function AdminCourierWorkspace() {
  const { hasRole, requestContext, session } = useAuth()
  const { requestId } = useParams()
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const [draftSearch, setDraftSearch] = useState(searchParams.get('search') ?? '')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [revisionOpen, setRevisionOpen] = useState(false)
  const [revisionReason, setRevisionReason] = useState('')
  const [completionOpen, setCompletionOpen] = useState(false)
  const [completion, setCompletion] = useState<CourierCompletionResult | null>(null)
  const [shippingFee, setShippingFee] = useState('')
  const [completionRejected, setCompletionRejected] = useState(false)
  const completionCommand = useRef<CourierCompletionCommand | null>(null)
  const actionPending = useRef(false)
  const activeRequest = useRef(requestId)
  activeRequest.current = requestId

  const page = positiveInteger(searchParams.get('page'), 0)
  const status = searchParams.get('status') ?? ''
  const salesRepUserId = searchParams.get('salesRepUserId') ?? ''
  const accountId = searchParams.get('accountId') ?? ''
  const stockShortageOnly = searchParams.get('stockShortageOnly') === 'true'
  const requestedFrom = searchParams.get('requestedFrom') ?? ''
  const requestedTo = searchParams.get('requestedTo') ?? ''
  const search = searchParams.get('search') ?? ''
  const listPath = useMemo(() => {
    const params = new URLSearchParams({ page: String(page), size: String(PAGE_SIZE) })
    if (status) params.set('status', status)
    if (salesRepUserId) params.set('salesRepUserId', salesRepUserId)
    if (accountId) params.set('accountId', accountId)
    if (stockShortageOnly) params.set('stockShortageOnly', 'true')
    if (requestedFrom) params.set('requestedFrom', requestedFrom)
    if (requestedTo) params.set('requestedTo', requestedTo)
    if (search) params.set('search', search)
    return `/api/v1/admin/courier-requests?${params.toString()}`
  }, [accountId, page, requestedFrom, requestedTo, salesRepUserId, search, status, stockShortageOnly])
  const listQuery = useApiQuery<AdminCourierRequest[]>(hasRole('admin') && !requestId ? listPath : null)
  const overviewQuery = useApiQuery<AdminCourierOverview>(
    hasRole('admin') && !requestId ? '/api/v1/admin/courier-requests/overview' : null,
  )
  const detailQuery = useApiQuery<AdminCourierRequest>(
    hasRole('admin') && requestId
      ? `/api/v1/admin/courier-requests/${encodeURIComponent(requestId)}`
      : null,
  )
  const repsQuery = useApiPagedQuery<AdminUser>(
    hasRole('admin') && !requestId ? '/api/v1/admin/users?page=0&page_size=100&role=sales_rep&sort=name,asc' : null,
  )
  const accountsQuery = useApiPagedQuery<Account>(
    hasRole('admin') && !requestId ? '/api/v1/accounts?size=100' : null,
  )
  const previewQuery = useApiQuery<PurchaseStatement[]>(hasRole('admin') && requestId && completionOpen ? `/api/v1/courier-requests/${encodeURIComponent(requestId)}/trade-statements/preview` : null)
  const previewGoods = previewQuery.data?.find(item => item.statementTypeCode === 'internal_supply')?.totalAmount ?? null
  const requests = listQuery.data ?? []
  const selected = requestId ? detailQuery.data : null
  const stockReady = !detailQuery.loading && !detailQuery.error && selected?.currentStockShortageVariantCount === 0
    && Boolean(selected.currentStockAvailability?.length)
    && selected.currentStockAvailability!.every(item => item.currentStockQuantity != null && item.shortageQuantity === 0)


  useEffect(() => {
    setDraftSearch(search)
  }, [search])

  useEffect(() => {
    setMessage(null)
    setActionError(null)
    setCompletion(null)
    setRevisionOpen(false)
    setCompletionOpen(false)
    setRevisionReason('')
    setShippingFee('')
    completionCommand.current = null
  }, [selected?.id])

  if (!hasRole('admin')) return <Navigate replace to="/dashboard" />

  const changeFilter = (name: string, value: string) => {
    const next = new URLSearchParams(searchParams)
    if (value) next.set(name, value)
    else next.delete(name)
    if (name !== 'page') next.delete('page')
    setSearchParams(next)
  }

  const selectRequest = (id: string) => {
    navigate({ pathname: `/courier/${id}`, search: searchParams.toString() })
  }

  const returnToList = () => {
    navigate({ pathname: '/courier', search: searchParams.toString() })
  }

  const openStatement = (type: 'internal_supply' | 'account_sale') => {
    if (!selected) return
    const next = new URLSearchParams(searchParams)
    next.set('type', type)
    navigate({ pathname: `/courier/${selected.id}/statements`, search: next.toString() })
  }

  const formatRequestTime = (value: string | null) => value ? new Intl.DateTimeFormat('ko-KR', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    hour12: false, timeZone: session?.tenant.timezone ?? 'Asia/Seoul',
  }).format(new Date(value)) : '—'

  const reload = async () => {
    if (requestId) await detailQuery.reload()
    else await Promise.all([listQuery.reload(), overviewQuery.reload(), repsQuery.reload(), accountsQuery.reload()])
  }

  const startReview = async () => {
    if (!requestContext || !selected) return
    await runAction(async () => {
      await api.post(`/api/v1/courier-requests/${selected.id}/central-review`, requestContext)
      setMessage('관리자 확인을 시작했습니다. 제품·수량·판매단가는 읽기 전용입니다.')
      await reload()
    }, '확인을 시작하지 못했습니다.')
  }

  const requestRevision = async () => {
    if (!requestContext || !selected || !revisionReason.trim()) return
    await runAction(async () => {
      await api.post(
        `/api/v1/courier-requests/${selected.id}/central-revision-request`,
        requestContext,
        { reason: revisionReason.trim() },
      )
      setRevisionOpen(false)
      setRevisionReason('')
      setMessage('요청 전체를 반송했습니다. 담당자가 같은 요청번호의 수정본을 다시 제출할 수 있습니다.')
      await reload()
    }, '요청을 반송하지 못했습니다.')
  }

  const restartCompletion = () => { completionCommand.current = null; setCompletionRejected(false); setShippingFee(''); setCompletionOpen(false); setActionError(null) }
  const completeRequest = async () => {
    if (!requestContext || !selected || actionPending.current || !stockReady || courierPriceReviewRequired(selected) || parseCourierShippingFee(shippingFee) == null || previewQuery.loading || Boolean(previewQuery.error) || previewGoods == null) return
    await runAction(async () => {
      const startedId = selected.id
      const body: CourierCompletionCommand = completionCommand.current ?? {
        lines: selected.lines.map((line) => ({
          courierRequestDetailId: line.id,
          shippedQuantity: line.requestedQuantity,
          shortageQuantity: 0,
        })),
        supplierStatementNumber: null,
        note: '본사 Admin 중앙창고 전량 출고',
        shippingFee: parseCourierShippingFee(shippingFee)!,
        idempotencyKey: crypto.randomUUID(),
      }
      completionCommand.current = body
      setCompletionRejected(false)
      const response = await api.post<CourierCompletionResult, CourierCompletionCommand>(
        `/api/v1/courier-requests/${selected.id}/central-completion`,
        requestContext,
        body,
        { idempotencyKey: body.idempotencyKey },
      )
      if (activeRequest.current !== startedId) return
      completionCommand.current = null
      setCompletion(response.data)
      setCompletionOpen(false)
      setMessage('중앙창고 전량 출고가 완료되었습니다. 재고·내부공급·약국 매출 결과가 함께 확정되었습니다.')
      await reload()
    }, '중앙창고 출고를 완료하지 못했습니다.')
  }

  const runAction = async (work: () => Promise<void>, fallback: string) => {
    if (actionPending.current) return
    actionPending.current = true
    setBusy(true)
    setActionError(null)
    setMessage(null)
    try {
      await work()
    } catch (caught) {
      if (completionCommand.current && caught instanceof ApiError && courierCompletionRolledBack(caught.status, caught.code)) { setCompletionRejected(true); if (caught.status !== 409) await reload() }
      if (caught instanceof ApiError && ['INV-002', 'INV-003'].includes(caught.code)) {
        setActionError(`중앙창고 재고가 변경되어 출고하지 않았습니다. 실제 재고가 있다면 재고를 조정한 후 다시 확인해 주세요.${caught.correlationId ? ` · 문의 코드: ${caught.correlationId}` : ''}`)
        await reload()
      } else if (caught instanceof ApiError && caught.status === 409) {
        const explanation = caught.code.includes('STOCK')
          ? '중앙창고 재고가 부족하여 출고를 확정하지 않았습니다. 재고를 보정한 뒤 같은 요청으로 다시 시도해 주세요.'
          : caught.message
        setActionError(`${explanation}${caught.correlationId ? ` · 문의 코드: ${caught.correlationId}` : ''}`)
        await reload()
      } else {
        setActionError(caught instanceof ApiError ? caught.message : fallback)
      }
    } finally {
      actionPending.current = false
      setBusy(false)
    }
  }

  const totalPages = Math.max(listQuery.meta?.totalPages ?? 1, 1)
  const totalElements = listQuery.meta?.totalElements ?? requests.length

  return (
    <main className="page admin-courier-page" data-screen="ADM-CRQ-001">
      <PageHeader
        eyebrow="중앙창고 운영"
        title="택배 요청"
        description="본사 중앙창고에서 약국으로 바로 보내는 요청만 확인합니다. 매입처 직배송과 차량 택배는 이 작업공간에 표시되지 않습니다."
        meta={<span>전량 출고 또는 요청 전체 반송 · 부분출고 없음</span>}
      />

      {!requestId && <section aria-label="중앙창고 택배 현황" className="admin-courier-overview">
        <QueryState correlationId={overviewQuery.correlationId} error={overviewQuery.error} loading={overviewQuery.loading} onRetry={() => void overviewQuery.reload()} />
        {overviewQuery.data && !overviewQuery.loading && !overviewQuery.error && <div className="admin-courier-metrics">
          <CourierMetric label="확인 대기" value={overviewQuery.data.requestedCount} description="담당자 요청 · 재제출 포함" />
          <CourierMetric label="확인 중" value={overviewQuery.data.inReviewCount} description="관리자 확인 진행 중" />
          <CourierMetric label="오늘 출고 완료" value={overviewQuery.data.completedTodayCount} description={overviewQuery.data.businessDate} />
          <CourierMetric label="반송 · 수정 대기" value={overviewQuery.data.revisionRequestedCount} description="담당자 수정 후 재제출" />
          <CourierMetric label="부족재고 경고" value={overviewQuery.data.stockShortageRequestCount} description="현재 중앙창고 재고 기준" warning />
        </div>}
      </section>}

      {!requestId && <section aria-label="중앙창고 택배 요청 필터" className="admin-courier-filters">
        <label>상태
          <select aria-label="택배 요청 상태" onChange={(event) => changeFilter('status', event.target.value)} value={status}>
            <option value="">전체</option>
            <option value="requested">확인 대기</option>
            <option value="in_review">확인 중</option>
            <option value="revision_requested">반송</option>
            <option value="completed">출고 완료</option>
            <option value="cancelled">취소</option>
          </select>
        </label>
        <label>약국
          <select aria-label="약국" onChange={(event) => changeFilter('accountId', event.target.value)} value={accountId}>
            <option value="">전체 약국</option>
            {(accountsQuery.data ?? []).map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
          </select>
        </label>
        <label>담당자
          <select aria-label="영업 담당자" onChange={(event) => changeFilter('salesRepUserId', event.target.value)} value={salesRepUserId}>
            <option value="">전체 담당자</option>
            {(repsQuery.data ?? []).map((rep) => <option key={rep.id} value={rep.id}>{rep.name}</option>)}
          </select>
        </label>
        <label>요청 시작일<input aria-label="요청 시작일" onChange={(event) => changeFilter('requestedFrom', event.target.value)} type="date" value={requestedFrom} /></label>
        <label>요청 종료일<input aria-label="요청 종료일" onChange={(event) => changeFilter('requestedTo', event.target.value)} type="date" value={requestedTo} /></label>
        <form className="admin-courier-search" onSubmit={(event) => { event.preventDefault(); changeFilter('search', draftSearch.trim()) }}>
          <label>검색<input aria-label="택배 요청 검색" onChange={(event) => setDraftSearch(event.target.value)} placeholder="요청번호 · 약국 · 담당자 · 제품" value={draftSearch} /></label>
          <button className="secondary-button" type="submit">검색</button>
        </form>
        <label className="admin-courier-check"><input checked={stockShortageOnly} onChange={(event) => changeFilter('stockShortageOnly', event.target.checked ? 'true' : '')} type="checkbox" />재고부족만 보기</label>
        <button className="filter-reset-button" onClick={() => setSearchParams({})} type="button">필터 초기화</button>
      </section>}

      {(message || actionError) && !revisionOpen && !completionOpen && <div className={actionError ? 'form-error admin-courier-message' : 'success-banner admin-courier-message'} role={actionError ? 'alert' : 'status'}>{actionError ?? message}</div>}

      {!requestId && <QueryState
        correlationId={listQuery.error ? listQuery.correlationId : repsQuery.error ? repsQuery.correlationId : accountsQuery.correlationId}
        empty={!listQuery.loading && !listQuery.error && requests.length === 0}
        emptyDescription={hasFilters(searchParams) ? '검색어 또는 필터를 바꿔 다시 확인해 주세요.' : '담당자가 중앙창고 직배송을 요청하면 이곳에 표시됩니다.'}
        emptyTitle={hasFilters(searchParams) ? '조건에 맞는 중앙창고 요청이 없습니다.' : '중앙창고 택배 요청이 없습니다.'}
        error={listQuery.error ?? repsQuery.error ?? accountsQuery.error}
        loading={listQuery.loading || repsQuery.loading || accountsQuery.loading}
        onRetry={() => void reload()}
        variant={hasFilters(searchParams) ? 'no-results' : 'default'}
      />}

      {!requestId && !listQuery.loading && !listQuery.error && requests.length > 0 && (
        <section className="admin-courier-workspace">
          <section aria-label="중앙창고 택배 요청 목록" className="panel admin-courier-list-panel">
            <header><div><p className="eyebrow">중앙창고 처리 대기열</p><h2>{totalElements}건</h2></div><span>{page + 1} / {totalPages} 페이지</span></header>
            <div className="admin-courier-table-wrap">
              <table>
                <thead><tr><th>요청번호</th><th>요청일</th><th>담당자</th><th>약국</th><th className="numeric">품목 / 낱개</th><th className="numeric">판매금액</th><th>재고경고</th><th>상태</th></tr></thead>
                <tbody>{requests.map((request) => <tr key={request.id}>
                  <td><button onClick={() => selectRequest(request.id)} type="button"><strong>{displayCourierRequestNumber(request.requestNo)}</strong><small>중앙창고 직배송</small></button></td>
                  <td>{formatRequestTime(request.requestedAt)}</td>
                  <td>{request.salesRepName ?? '담당자 정보 없음'}</td>
                  <td><strong>{request.accountName ?? request.recipientName}</strong><small>{request.recipientName}</small></td>
                  <td className="numeric">{request.lines.length} / {quantityTotal(request)}개</td>
                  <td className="numeric strong">{formatCurrency(saleTotal(request))}</td>
                  <td><StockWarning count={request.currentStockShortageVariantCount} /></td>
                  <td><CourierStatusBadge status={request.status} /></td>
                </tr>)}</tbody>
              </table>
            </div>
            <footer className="admin-courier-pagination">
              <button className="secondary-button" disabled={page === 0} onClick={() => changeFilter('page', String(page - 1))} type="button">이전</button>
              <span>{page + 1} / {totalPages}</span>
              <button className="secondary-button" disabled={page + 1 >= totalPages} onClick={() => changeFilter('page', String(page + 1))} type="button">다음</button>
            </footer>
          </section>
        </section>
      )}

      {requestId && <section aria-label="중앙창고 택배 요청 상세" className="panel admin-courier-detail" data-screen="ADM-CRQ-002">
            {!selected && <button className="admin-courier-back" onClick={returnToList} type="button">← 목록</button>}
            {requestId && <QueryState correlationId={detailQuery.correlationId} error={detailQuery.error} loading={detailQuery.loading} onRetry={() => void detailQuery.reload()} />}
            {selected && (!requestId || !detailQuery.loading) && <>
              <header className="admin-courier-detail-heading">
                <div><button className="admin-courier-back" onClick={returnToList} type="button">← 목록</button><p className="eyebrow">중앙창고 직배송 상세</p><h2>{displayCourierRequestNumber(selected.requestNo)}</h2></div>
                <CourierStatusBadge status={selected.status} />
              </header>
              <dl className="admin-courier-facts">
                <div><dt>담당자</dt><dd>{selected.salesRepName ?? '담당자 정보 없음'}</dd></div>
                <div><dt>약국</dt><dd>{selected.accountName ?? selected.recipientName}</dd></div>
                <div><dt>배송지</dt><dd>{selected.addressLine1}{selected.addressLine2 ? ` ${selected.addressLine2}` : ''}</dd></div>
                <div><dt>수령인 · 연락처</dt><dd>{selected.recipientName} · {selected.phone}</dd></div>
                <div><dt>요청일시</dt><dd>{formatRequestTime(selected.requestedAt)}</dd></div>
                <div><dt>처리기관</dt><dd>본사 중앙창고 · 고정</dd></div>
              </dl>
              {selected.status === 'revision_requested' && <div className="admin-courier-revision-banner"><strong>요청 전체가 반송되었습니다.</strong><p>담당자가 제품·수량·판매단가를 수정한 뒤 같은 요청번호로 다시 제출합니다.</p></div>}
              <CourierPriceReviewNotice request={selected} />
              <section className="admin-courier-lines">
                <header><h3>출고 품목</h3><span>읽기 전용 · {quantityTotal(selected)}개</span></header>
                {selected.lines.map((line) => <article key={line.id}>
                  <div><strong>{line.productName ?? '제품 정보 없음'}</strong><span>{line.variantName ?? line.productCode ?? '종류 정보 없음'}</span></div>
                  <dl>
                    <div><dt>전량 출고수량</dt><dd>{line.requestedQuantity}개</dd></div>
                    <div><dt>추천 판매 낱개단가</dt><dd>{line.priceProvenanceRefreshRequired ? '담당자 재확인 필요' : line.recommendedSalePrice == null ? '추천단가 기록 없음' : formatCourierUnitPrice(line.recommendedSalePrice)}</dd></div>
                    <div><dt>담당자 확정 판매 낱개단가</dt><dd>{formatCourierUnitPrice(line.saleUnitPrice)}</dd></div>
                    <div><dt>판매금액</dt><dd>{formatCurrency(courierLineAmount(line.requestedQuantity, line.saleUnitPrice))}</dd></div>
                  </dl>
                  {line.priceChangeReason && <p>판매단가 수정 사유 · {line.priceChangeReason}</p>}
                </article>)}
              </section>
              <section className="admin-courier-totals">
                <div><span>총 출고 낱개</span><strong>{quantityTotal(selected)}개</strong></div>
                <div><span>약국 판매금액</span><strong>{formatCurrency(saleTotal(selected))}</strong></div>
                <p>관리자는 제품·수량·담당자 확정 판매단가를 변경하지 않습니다. 오류가 있으면 요청 전체를 반송합니다.</p>
              </section>
              {['requested', 'in_review', 'completed'].includes(selected.status) && <section aria-label="중앙창고 거래명세서" className="admin-courier-statement-links">
                <h3>{selected.status === 'completed' ? '확정 거래명세서' : '거래명세서 미리보기'}</h3>
                <div><button className="secondary-button" onClick={() => openStatement('internal_supply')} type="button">내부공급 거래명세서</button><button className="secondary-button" onClick={() => openStatement('account_sale')} type="button">약국매출 거래명세서</button></div>
                <p>내부 출고단가와 약국 판매단가를 사용하는 별도 문서입니다.</p>
              </section>}
              <section className="admin-courier-timeline">
                <h3>처리 이력</h3>
                <div className="done"><span>✓</span><p><strong>담당자 요청 전달</strong><small>{selected.salesRepName ?? '담당자'} · {formatRequestTime(selected.requestedAt)}</small></p></div>
                <div><span>•</span><p><strong>현재 처리 상태</strong><CourierStatusBadge status={selected.status} /></p></div>
                {selected.status === 'completed' && <div className="done"><span>✓</span><p><strong>전량 출고완료</strong><small>{formatRequestTime(selected.completedAt)}</small></p></div>}
              </section>
              {selected.status === 'completed' && <CourierSettlementSummary settlement={completion ?? selected} requester={selected.salesRepName ?? '담당자'} confirmer={selected.shippingFeeConfirmedByUserId === session?.user.id ? session?.user.displayName : undefined} />}
              {completion && <section className="admin-courier-result" data-screen="ADM-CRQ-004"><strong>한 번에 확정된 처리 결과</strong><span>중앙창고 재고 감소 · 내부공급 생성 · 약국 매출 및 미수금 반영</span><small>차량재고와 외부 매입처 미지급금은 변하지 않습니다.</small></section>}
              {selected.status === 'requested' && <button className="primary-button admin-courier-full-action" disabled={busy} onClick={() => void startReview()} type="button">내가 확인 시작</button>}
              {selected.status === 'in_review' && <StockAvailability request={selected} loading={detailQuery.loading} error={detailQuery.error} onReload={() => void detailQuery.reload()} />}
              {selected.status === 'in_review' && <div className="admin-courier-actions">
                <button className="danger-button" disabled={busy} onClick={() => { setActionError(null); setRevisionOpen(true) }} type="button">요청 전체 반송</button>
                <button className="primary-button" disabled={busy || !stockReady || courierPriceReviewRequired(selected)} onClick={() => { setActionError(null); setCompletionOpen(true) }} type="button">중앙창고 전량 출고</button>
              </div>}
            </>}
      </section>}

      {revisionOpen && selected && <ActionDialog busy={busy} error={actionError} onDismiss={() => setRevisionOpen(false)} description="제품·수량·판매단가는 직접 수정하지 않습니다. 구체적인 사유를 남기면 담당자가 같은 요청번호의 수정본을 다시 제출합니다." title="요청 전체를 반송할까요?">
        <label>반송 사유<textarea disabled={busy} onChange={(event) => setRevisionReason(event.target.value)} placeholder="수정해야 할 내용을 구체적으로 입력해 주세요." rows={4} value={revisionReason} /></label>
        <footer><button className="secondary-button" disabled={busy} onClick={() => setRevisionOpen(false)} type="button">계속 확인</button><button className="danger-button" disabled={busy || !revisionReason.trim()} onClick={() => void requestRevision()} type="button">전체 반송</button></footer>
      </ActionDialog>}

      {completionOpen && selected && <ActionDialog busy={busy} error={actionError} onDismiss={() => setCompletionOpen(false)} description="부분출고 없이 모든 품목을 요청수량 그대로 출고합니다. 중앙창고 재고가 부족하면 어떤 재고·매출·미수금도 확정되지 않습니다." title="중앙창고 전량 출고를 완료할까요?">
        <CourierPriceReviewNotice request={selected} />
        <StockAvailability request={selected} loading={detailQuery.loading} error={detailQuery.error} onReload={() => void detailQuery.reload()} />
        <div className="admin-courier-confirm-summary"><span>요청번호 <strong>{displayCourierRequestNumber(selected.requestNo)}</strong></span><span>약국 <strong>{selected.accountName ?? selected.recipientName}</strong></span><span>전량 출고 <strong>{selected.lines.length}품목 · {quantityTotal(selected)}개</strong></span><span>약국 판매금액 <strong>{formatCurrency(saleTotal(selected))}</strong></span></div>
        <QueryState loading={previewQuery.loading} error={previewQuery.error} correlationId={previewQuery.correlationId} onRetry={() => void previewQuery.reload()} />
        <CourierFeeInput value={shippingFee} onChange={setShippingFee} disabled={busy} locked={Boolean(completionCommand.current)} goodsAmount={previewGoods} requester={selected.salesRepName ?? '담당자'} />
        {completionRejected && !detailQuery.loading && !detailQuery.error && selected.status === 'in_review' && !selected.shippingFeeConfirmed && !courierPriceReviewRequired(selected) && <button type="button" className="secondary-button" disabled={busy} onClick={restartCompletion}>최신 요청으로 다시 확인</button>}
        <div className="admin-courier-effect-note"><strong>완료 시 함께 확정</strong><span>중앙창고 재고 감소 · 내부공급 · 약국 매출 · 약국 미수금 · 거래명세서</span><small>차량재고 변동 없음 · 외부 매입/미지급금 없음</small></div>
        <footer><button className="secondary-button" disabled={busy} onClick={() => setCompletionOpen(false)} type="button">계속 확인</button><button className="primary-button" disabled={busy || !stockReady || courierPriceReviewRequired(selected) || parseCourierShippingFee(shippingFee) == null || previewQuery.loading || Boolean(previewQuery.error) || previewGoods == null} onClick={() => void completeRequest()} type="button">{busy ? '확정 중…' : '전량 출고완료'}</button></footer>
      </ActionDialog>}
    </main>
  )
}

function ActionDialog({ children, description, title, onDismiss, busy, error }: { children: ReactNode; description: string; title: string; onDismiss: () => void; busy: boolean; error: string | null }) {
  const titleId = useId()
  const focus = useDialogFocus<HTMLElement>({ onDismiss, busy })
  useEffect(() => { if (busy) focus.ref.current?.focus() }, [busy, focus.ref])
  useEffect(() => { if (error) focus.ref.current?.focus() }, [error, focus.ref])
  return <div className="modal-backdrop" role="presentation"><section {...focus} onKeyDown={(event) => {
    if (busy && event.key === 'Tab') { event.preventDefault(); focus.ref.current?.focus() }
    else focus.onKeyDown(event)
  }} tabIndex={-1} aria-busy={busy} aria-labelledby={titleId} aria-modal="true" className="audit-dialog admin-courier-dialog" role="dialog"><div><header><h2 id={titleId}>{title}</h2><p>{description}</p></header>{error && <p className="form-error" role="alert">{error}</p>}{children}</div></section></div>
}

function positiveInteger(value: string | null, fallback: number) {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback
}

function quantityTotal(request: CourierRequest) {
  return request.lines.reduce((sum, line) => sum + line.requestedQuantity, 0)
}

function saleTotal(request: CourierRequest) {
  return request.lines.reduce((sum, line) => sum + courierLineAmount(line.requestedQuantity, line.saleUnitPrice), 0)
}

function hasFilters(params: URLSearchParams) {
  return ['status', 'salesRepUserId', 'accountId', 'requestedFrom', 'requestedTo', 'search'].some((key) => Boolean(params.get(key)))
    || params.get('stockShortageOnly') === 'true'
}

function CourierMetric({ label, value, description, warning = false }: { label: string; value: number; description: string; warning?: boolean }) {
  return <article className={warning && value > 0 ? 'has-warning' : undefined}><span>{label}</span><strong>{value.toLocaleString('ko-KR')}<small>건</small></strong><p>{description}</p></article>
}

function StockWarning({ count }: { count: number | null | undefined }) {
  if (count == null) return <span className="admin-courier-stock-unknown">확인 전</span>
  return count > 0 ? <span className="admin-courier-stock-warning">{count}종 부족</span> : <span>—</span>
}

function CourierStatusBadge({ status }: { status: CourierRequest['status'] }) {
  const labels = { requested: '확인 대기', in_review: '확인 중', revision_requested: '반송 · 수정 대기', completed: '출고 완료', cancelled: '취소' }
  return <span className={`status-badge status-${status}`}>{labels[status]}</span>
}

function StockAvailability({ request, loading, error, onReload }: { request: AdminCourierRequest; loading: boolean; error: string | null; onReload: () => void }) {
  const unknown = loading || Boolean(error) || request.currentStockShortageVariantCount == null || !request.currentStockAvailability?.length
  const shortages = request.currentStockAvailability?.filter(item => (item.shortageQuantity ?? 0) > 0) ?? []
  return <section className="admin-courier-stock-check" aria-label="중앙창고 재고 확인" aria-live="polite">
    {unknown ? <p>{loading ? '재고 확인 중' : '재고 확인 필요'} · 재고를 확인하기 전에는 출고할 수 없습니다.</p> : shortages.length > 0 ? <>
      <p role="status">재고가 부족한 품목이 {request.currentStockShortageVariantCount}종 있습니다. 실제 재고가 있다면 재고를 조정한 후 출고할 수 있습니다.</p>
      <div className="report-table-wrap"><table><thead><tr><th>제품 · 규격</th><th className="numeric">요청 수량</th><th className="numeric">현재 재고</th><th className="numeric">부족 수량</th></tr></thead><tbody>{shortages.map(item => {
        const line = request.lines.find(line => line.productVariantId === item.productVariantId)
        return <tr key={item.productVariantId}><td><strong>{line?.productName ?? '상품 정보 없음'}</strong><small>{line?.variantName}</small></td><td className="numeric">{item.requestedQuantity?.toLocaleString('ko-KR')}개</td><td className="numeric">{item.currentStockQuantity?.toLocaleString('ko-KR')}개</td><td className="numeric">{item.shortageQuantity?.toLocaleString('ko-KR')}개</td></tr>
      })}</tbody></table></div>
    </> : <p>현재 재고가 충분합니다. 출고 직전에 재고를 다시 확인합니다.</p>}
    <button type="button" className="secondary-button" disabled={loading} onClick={onReload}>재고 다시 확인</button>
  </section>
}
