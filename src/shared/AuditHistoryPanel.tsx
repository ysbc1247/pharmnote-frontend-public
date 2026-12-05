import { useId, useState, type FormEvent } from 'react'
import type { AuditHistoryPageDto } from '../api/generated'
import { useApiQuery } from '../api/useApiQuery'
import { useAuth } from '../auth/authContextState'
import { QueryState } from './QueryState'
import './auditHistory.css'

interface AuditHistoryProps { endpoint: string; description: string; pageSizeParam?: 'size' | 'page_size'; productManagementEnabled?: boolean }

export function AuditHistoryPanel({ endpoint, description, pageSizeParam = 'size', productManagementEnabled = false }: AuditHistoryProps) {
  const { session, requestContext } = useAuth()
  return <AuditHistoryWorkspace key={`${requestContext?.tenantSubdomain}:${session?.user.id}:${endpoint}:${pageSizeParam}:${productManagementEnabled}`} endpoint={endpoint} description={description} pageSizeParam={pageSizeParam} productManagementEnabled={productManagementEnabled} />
}

function AuditHistoryWorkspace({ endpoint, description, pageSizeParam = 'size', productManagementEnabled = false }: AuditHistoryProps) {
  const { session, hasRole } = useAuth()
  const rangeHelpId = useId()
  const timeZone = session?.tenant.timezone ?? 'Asia/Seoul'
  const today = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  const [from, setFrom] = useState(() => shiftDate(today, -6))
  const [to, setTo] = useState(today)
  const [applied, setApplied] = useState({ from, to })
  const [cursors, setCursors] = useState([''])
  const cursor = cursors.at(-1) ?? ''
  const queryParams = new URLSearchParams({ from: applied.from, to: applied.to, [pageSizeParam]: '20' })
  if (cursor) queryParams.set('cursor', cursor)
  const allowed = hasRole('admin') || (productManagementEnabled && /^\/api\/v1\/products\/[^/?]+\/audit-events$/.test(endpoint))
  const query = useApiQuery<AuditHistoryPageDto>(allowed ? `${endpoint}?${queryParams}` : null)
  const invalid = dateRangeError(from, to)
  const invalidResponse = query.data && !Array.isArray(query.data.items) ? '이력 조회 응답을 확인하지 못했습니다. 다시 불러와 주세요.' : null
  const items = query.data?.items ?? []
  const visible = !query.loading && !query.error && !invalidResponse
  function apply(event: FormEvent) {
    event.preventDefault()
    if (invalid) return
    setApplied({ from, to }); setCursors([''])
    if (from === applied.from && to === applied.to && cursors.length === 1) void query.reload()
  }
  if (!allowed) return <section className="audit-history-access" role="alert"><h2>조회 권한이 없습니다</h2><p>관리자에게 이력 확인을 요청해 주세요.</p></section>

  return <section className="audit-history-panel" aria-label="변경 이력 조회">
    <p className="audit-history-description">{description}</p>
    <form className="audit-history-filters" onSubmit={apply}>
      <label>시작일<input type="date" required value={from} onChange={event => setFrom(event.target.value)} aria-describedby={rangeHelpId} /></label>
      <label>종료일<input type="date" required value={to} onChange={event => setTo(event.target.value)} aria-describedby={rangeHelpId} /></label>
      <button className="primary-button" type="submit" disabled={Boolean(invalid) || query.loading}>기간 적용</button>
      <button className="secondary-button" type="button" disabled={query.loading} onClick={() => void query.reload()}>새로고침</button>
      <p id={rangeHelpId} className={invalid ? 'form-error' : 'audit-history-range-help'} role={invalid ? 'alert' : undefined}>{invalid ?? '기본 최근 7일 · 한 번에 최대 90일을 조회합니다.'}</p>
    </form>
    <p className="audit-history-applied">조회 기간 {query.data?.from ?? applied.from} — {query.data?.to ?? applied.to}</p>
    {visible && query.data?.restrictedHistoryAvailable && <p className="audit-history-restricted" role="status">일부 비공개 이력이 있습니다. 현재 권한으로 확인 가능한 이력만 표시합니다.</p>}
    <QueryState correlationId={query.correlationId} loading={query.loading} error={query.error ?? invalidResponse} onRetry={() => void query.reload()} empty={visible && items.length === 0} emptyTitle="조회 가능한 변경 이력이 없습니다." emptyDescription="선택한 기간과 현재 권한 범위에서 확인할 이력이 없습니다." />
    {visible && items.length > 0 && <ol className="audit-history-items">{items.map((item, index) => <li key={item.id ?? `${item.occurredAt}:${index}`}>
      <div className="audit-history-context"><time>{formatTimestamp(item.occurredAt, timeZone)}</time><span>{item.actorName ?? '처리자 기록 없음'}</span></div>
      <div className="audit-history-content"><strong>{item.summary || '업무 변경 기록'}</strong><p>{entityLabel(item.entityType)} · {item.outcome === 'failure' ? '처리 실패' : item.outcome === 'denied' ? '요청 거절' : item.outcome === 'success' ? '처리 완료' : '처리 기록'}</p>
        {(item.changes?.length || item.correlationId) ? <details><summary>상세 확인{item.changes?.length ? ` · 변경 ${item.changes.length}개` : ''}</summary>{Boolean(item.changes?.length) && <dl className="audit-history-changes">{item.changes?.map((change, changeIndex) => <div key={`${change.field}:${changeIndex}`}><dt>{change.label ?? '변경 항목'}</dt><dd><span>{changeValue(change.field, change.before)}</span><span aria-label="변경 후">→</span><strong>{changeValue(change.field, change.after)}</strong></dd></div>)}</dl>}{item.correlationId && <p className="audit-history-correlation">문의 코드 {item.correlationId}</p>}</details> : null}
      </div>
    </li>)}</ol>}
    <nav className="audit-history-pager" aria-label="변경 이력 페이지"><button className="secondary-button" type="button" disabled={cursors.length === 1 || query.loading} onClick={() => setCursors(current => current.length > 1 ? current.slice(0, -1) : current)}>이전</button><span>{cursors.length}페이지</span><button className="secondary-button" type="button" disabled={!visible || !query.data?.nextCursor} onClick={() => { const next = query.data?.nextCursor; if (next) setCursors(current => current.at(-1) === next ? current : [...current, next]) }}>다음</button></nav>
  </section>
}

function dateRangeError(from: string, to: string) {
  const parse = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
  if (!parse(from) || !parse(to)) return '시작일과 종료일을 선택해 주세요.'
  const dates = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1
  if (dates < 1) return '종료일은 시작일보다 빠를 수 없습니다.'
  return dates > 90 ? '조회 기간은 최대 90일입니다.' : null
}
function shiftDate(value: string, days: number) { return new Date(Date.parse(`${value}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10) }
function formatTimestamp(value: string | undefined, timeZone: string) { return value ? new Intl.DateTimeFormat('ko-KR', { timeZone, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '일시 기록 없음' }
function entityLabel(value: string | undefined) { return ({ product: '제품', product_variant: 'Variant', pack_unit: '포장단위', product_pack_unit: '포장단위', product_price: '판매가격', account: '거래처', supplier: '매입처', user: '사용자', application_user: '사용자', user_invitation: '사용자 초대' } as Record<string, string>)[value ?? ''] ?? '업무' }

function changeValue(field: string | undefined, value: string | null | undefined) {
  if (value == null) return '값 없음'
  if (field === 'active' && (value === 'true' || value === 'false')) return value === 'true' ? '사용 중' : '사용 중지'
  if (field === 'memo_present' && (value === 'true' || value === 'false')) return value === 'true' ? '등록됨' : '미등록'
  return value
}
