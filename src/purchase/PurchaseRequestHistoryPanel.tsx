import { useId, useState, type FormEvent } from 'react'
import type { PurchaseRequestHistoryPageDto } from '../api/generated'
import { useApiQuery } from '../api/useApiQuery'
import { useAuth } from '../auth/authContextState'
import { QueryState } from '../shared/QueryState'
import { purchaseReturnReasonLabel } from './purchaseFormatting'
import '../shared/auditHistory.css'
import './purchaseHistory.css'

export function PurchaseRequestHistoryPanel({ requestId, version }: { requestId: string; version: number }) {
  const { session, requestContext } = useAuth()
  return <HistoryWorkspace key={`${requestContext?.tenantSubdomain}:${session?.user.id}:${requestId}:${version}`} requestId={requestId} />
}

function HistoryWorkspace({ requestId }: { requestId: string }) {
  const { session } = useAuth()
  const helpId = useId()
  const timeZone = session?.tenant.timezone ?? 'Asia/Seoul'
  const today = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  const [from, setFrom] = useState(() => new Date(Date.parse(`${today}T00:00:00Z`) - 6 * 86_400_000).toISOString().slice(0, 10))
  const [to, setTo] = useState(today)
  const [applied, setApplied] = useState({ from, to })
  const [cursors, setCursors] = useState([''])
  const params = new URLSearchParams({ from: applied.from, to: applied.to, size: '20' })
  const cursor = cursors.at(-1)
  if (cursor) params.set('cursor', cursor)
  const query = useApiQuery<PurchaseRequestHistoryPageDto>(`/api/v1/purchase-requests/${encodeURIComponent(requestId)}/history?${params}`)
  const invalid = rangeError(from, to)
  const responseError = query.data && !Array.isArray(query.data.items) ? '처리 이력을 확인하지 못했습니다. 다시 불러와 주세요.' : null
  const visible = !query.loading && !query.error && !responseError
  const items = query.data?.items ?? []
  function apply(event: FormEvent) {
    event.preventDefault()
    if (invalid) return
    setApplied({ from, to }); setCursors([''])
    if (from === applied.from && to === applied.to && cursors.length === 1) void query.reload()
  }
  return <section className="audit-history-panel purchase-request-history" aria-label="요청 처리 이력">
    <h2>요청 처리 이력</h2><p className="audit-history-description">요청 제출, 반송과 재제출, 출고완료 당시의 처리 내역을 확인합니다.</p>
    <form className="audit-history-filters" onSubmit={apply}>
      <label>시작일<input aria-describedby={helpId} required type="date" value={from} onChange={event => setFrom(event.target.value)} /></label>
      <label>종료일<input aria-describedby={helpId} required type="date" value={to} onChange={event => setTo(event.target.value)} /></label>
      <button className="secondary-button" disabled={Boolean(invalid) || query.loading} type="submit">기간 적용</button>
      <button className="secondary-button" disabled={query.loading} onClick={() => void query.reload()} type="button">이력 새로고침</button>
      <p className={invalid ? 'form-error' : 'audit-history-range-help'} id={helpId} role={invalid ? 'alert' : undefined}>{invalid ?? '기본 최근 7일 · 한 번에 최대 90일을 조회합니다.'}</p>
    </form>
    <p className="audit-history-applied">조회 기간 {query.data?.from ?? applied.from} — {query.data?.to ?? applied.to}</p>
    <QueryState loading={query.loading} error={query.error ?? responseError} correlationId={query.correlationId} onRetry={() => void query.reload()} empty={visible && items.length === 0} emptyTitle="조회 기간의 처리 이력이 없습니다." emptyDescription="조회 기간을 바꾸면 이전 처리 내역을 확인할 수 있습니다." />
    {visible && items.length > 0 && <ol className="audit-history-items">{items.map((item, index) => <li key={item.id ?? index}>
      <div className="audit-history-context"><time>{item.occurredAt ? new Intl.DateTimeFormat('ko-KR', { timeZone, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.occurredAt)) : '일시 기록 없음'}</time><span>{item.actorName ?? '처리자 기록 없음'}</span></div>
      <div className="audit-history-content"><strong>{item.summary ?? '요청 처리 기록'}</strong>
        {item.contextAvailable ? <><p>{item.revisionNo != null ? `${item.revisionNo === 0 ? '최초 요청' : `${item.revisionNo}차 수정`} · ` : ''}{item.fromStatus ? `${purchaseStatusLabel(item.fromStatus)} → ` : ''}{purchaseStatusLabel(item.toStatus)}</p>
          {item.reasonCode && <p>반송 사유 · {purchaseReturnReasonLabel(item.reasonCode)}</p>}{item.memo && <p className="purchase-history-memo">{item.memo}</p>}
          {Boolean(item.lineRemarks?.length) && <details><summary>품목별 메모 · {item.lineRemarks?.length}개</summary><ul className="purchase-history-remarks">{item.lineRemarks?.map((remark, remarkIndex) => <li key={remark.requestDetailId ?? remarkIndex}><strong>{remark.productNameSnapshot ?? '제품 기록 없음'} · {remark.productVariantNameSnapshot ?? '규격 기록 없음'}{remark.lineAction === 'return' ? ' · 반품' : ''}</strong><p className="purchase-history-memo">{remark.remark}</p></li>)}</ul></details>}
        </> : <p className="purchase-history-unknown">이전 기록에는 수정 차수와 상세 처리 내용이 저장되어 있지 않습니다.</p>}
      </div>
    </li>)}</ol>}
    <nav className="audit-history-pager" aria-label="요청 이력 페이지"><button className="secondary-button" disabled={cursors.length === 1 || query.loading} onClick={() => setCursors(current => current.slice(0, -1))} type="button">이전</button><span>{cursors.length}페이지</span><button className="secondary-button" disabled={!visible || !query.data?.nextCursor} onClick={() => { const next = query.data?.nextCursor; if (next) setCursors(current => current.at(-1) === next ? current : [...current, next]) }} type="button">다음</button></nav>
  </section>
}

function purchaseStatusLabel(status: string | null | undefined) {
  return ({ draft: '작성 중', submitted: '확인 대기', supplier_reviewing: '확인 중', returned: '담당자 수정 대기', completed: '출고완료', cancelled: '취소' } as Record<string, string>)[status ?? ''] ?? '상태 기록 없음'
}
function rangeError(from: string, to: string) {
  const valid = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
  if (!valid(from) || !valid(to)) return '시작일과 종료일을 선택해 주세요.'
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1
  return days < 1 ? '종료일은 시작일보다 빠를 수 없습니다.' : days > 90 ? '조회 기간은 최대 90일입니다.' : null
}
