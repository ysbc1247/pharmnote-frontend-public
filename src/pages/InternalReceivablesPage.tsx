import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { downloadInternalReceivables, internalFilterKeys, internalFilters, internalParams, type InternalReceivableFilters, type InternalReceivableReport, type InternalReceivableEntryPage, type InternalReceivableOwnerRow } from '../api/internalReceivables'
import { useApiQuery } from '../api/useApiQuery'
import { usePagedApiQuery } from '../api/usePagedApiQuery'
import { useAuth } from '../auth/authContextState'
import { PageHeader } from '../shared/PageHeader'
import { QueryState } from '../shared/QueryState'
import { ListPagination } from '../shared/ListPagination'
import { CompositionSearchInput } from '../shared/CompositionSearchInput'
import { formatCurrency } from '../shared/format'
import { useScopedOperation } from '../shared/useScopedOperation'

const money = (value: number | null | undefined) => value == null ? '기록 없음' : formatCurrency(value)
const pageNumber = (value: string | null) => value && /^\d{1,7}$/.test(value) ? Math.min(Number(value), 1000000) : 0

export function InternalReceivablesPage() {
  const { session } = useAuth()
  return <InternalReceivablesWorkspace key={`${session?.tenant.id}:${session?.user.id}`} />
}
function InternalReceivablesWorkspace() {
  const { session, requestContext } = useAuth()
  const timezone = session?.tenant.timezone ?? 'Asia/Seoul'
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  const [params, setParams] = useSearchParams()
  const latest = useRef(params)
  useEffect(() => { latest.current = params }, [params])
  const filters = internalFilters(params, today)
  const page = pageNumber(params.get('page'))
  const ledgerPage = pageNumber(params.get('ledgerPage'))
  const selectedId = params.get('selected')
  const query = useApiQuery<InternalReceivableReport>(`/api/v1/admin/internal-receivables/report?${internalParams(filters, page)}`)
  const ledger = useApiQuery<InternalReceivableEntryPage>(selectedId ? `/api/v1/admin/internal-receivables/report/${encodeURIComponent(selectedId)}/ledger?${internalParams(filters, ledgerPage)}` : null)
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const controller = useRef<AbortController | null>(null)
  const operation = useScopedOperation(requestContext?.accessToken ?? '')
  useEffect(() => () => controller.current?.abort(), [])
  function update(fn: (next: URLSearchParams) => void) {
    const next = new URLSearchParams(latest.current); fn(next); latest.current = next; setParams(next)
  }
  function apply(value: InternalReceivableFilters) {
    update(next => { for (const key of internalFilterKeys) value[key] ? next.set(key, value[key]) : next.delete(key)
      next.delete('page'); next.delete('ledgerPage'); next.delete('selected') })
  }
  function reset() { update(next => { [...internalFilterKeys, 'page', 'ledgerPage', 'selected'].forEach(key => next.delete(key)) }) }
  async function download(scope: 'owners' | 'ledger') {
    if (!requestContext) return
    const op = operation.begin(); if (!op) return
    controller.current = new AbortController(); setExporting(true); setExportError(null)
    try {
      const blob = await downloadInternalReceivables(requestContext, filters, scope, scope === 'ledger' ? selectedId ?? undefined : undefined, controller.current.signal)
      if (!op.isCurrent()) return
      const url = URL.createObjectURL(blob); const anchor = document.createElement('a')
      anchor.href = url; anchor.download = `PharmNote-내부미수금-${scope}-${filters.fromDate}-${filters.toDate}.xlsx`
      document.body.append(anchor); anchor.click(); anchor.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (caught) { if (op.isCurrent() && !controller.current.signal.aborted) setExportError(caught instanceof Error ? caught.message : '엑셀 생성에 실패했습니다. 다시 시도해 주세요.') }
    finally { op.finish(); if (op.isCurrent()) setExporting(false) }
  }
  const data = query.data
  const summary = data?.summary
  const dateTime = (value: string | undefined) => value ? new Intl.DateTimeFormat('ko-KR', { timeZone: data?.timezone ?? timezone, dateStyle: 'short', timeStyle: 'short' }).format(new Date(value)) : '기록 없음'
  return <main className="page ledger-page internal-receivable-page" data-screen="ADM-TIR-001">
    <PageHeader eyebrow="담당자 정산" title="내부미수금" description="중앙창고 차량 출고와 택배 공급으로 발생한 담당자별 내부미수금 및 변동 내역을 조회합니다." actions={<button type="button" className="secondary-button" disabled={query.loading || ledger.loading} onClick={() => void Promise.all([query.reload(), ledger.reload()])}>새로고침</button>} />
    <ReceivableFilters key={params.toString()} value={filters} today={today} timezone={timezone} onApply={apply} onReset={reset} />
    <QueryState loading={query.loading} error={query.error} correlationId={query.correlationId} onRetry={() => void query.reload()} />
    {!query.loading && !query.error && data && <>
      <section className="panel ledger-summary" aria-label="내부미수금 잔액 요약"><h2>현재 현황과 기간 요약</h2>
        <p>담당자·현재 잔액 조건에 맞는 계정의 전체 이력 기준입니다. 발생 경로·유형·문서번호 조건은 잔액을 바꾸지 않습니다.</p>
        <dl><dt>현재 내부미수금 합계</dt><dd>{money(summary?.currentBalance)}</dd><dt>미수금 보유 담당자</dt><dd>{summary?.positiveOwnerCount ?? 0}명</dd>
          <dt>기간 시작 잔액</dt><dd>{money(summary?.openingBalance)}</dd><dt>기간 발생액</dt><dd>{money(summary?.increaseAmount)}</dd>
          <dt>기간 취소액 (차감)</dt><dd>{money(summary?.cancellationAmount)}</dd><dt>기간 종료 잔액</dt><dd>{money(summary?.closingBalance)}</dd></dl>
        <p className="internal-receivable-asof">기간 시작 잔액 + 발생액 − 취소액 = 기간 종료 잔액 · 조회 기준 {dateTime(data.generatedAt)}</p>
      </section>
      <section className="panel ledger-results"><div className="ledger-results-heading"><div><h2>조회 원장 결과 합계</h2><p>모든 표시 조건을 적용한 전체 {data.filteredEntryCount ?? 0}건 · 증감 {money(data.filteredAmountDelta)}</p></div>
        <button type="button" className="secondary-button" disabled={exporting} onClick={() => void download('owners')}>{exporting ? '엑셀 생성 중…' : '담당자 요약 전체 엑셀'}</button></div>
        <p>담당자 요약 엑셀은 담당자·잔액 조건의 전체 계정입니다. 원장 표시 조건은 별도 원장 엑셀에 적용합니다.</p>
        {exportError && <p role="alert" className="form-error">{exportError}</p>}
      </section>
      <section className="panel table-panel"><div className="ledger-results-heading"><h2>담당자별 잔액</h2><label>정렬<select value={filters.sort} onChange={event => apply({ ...filters, sort: event.target.value })}>
        <option value="updated_desc">최근 반영 내림차순</option><option value="updated_asc">최근 반영 오름차순</option><option value="balance_desc">현재 잔액 내림차순</option><option value="balance_asc">현재 잔액 오름차순</option></select></label></div>
        <div className="ledger-table-scroll" tabIndex={0} role="region" aria-label="담당자별 잔액 가로 스크롤"><table className="internal-receivable-table"><thead><tr><th>담당자</th>{['기간 시작 잔액', '기간 발생액', '기간 취소액', '기간 종료 잔액', '현재 잔액'].map(text => <th className="numeric" key={text}>{text}</th>)}<th>최근 반영</th><th>상세 원장</th></tr></thead><tbody>
          {data.owners?.map(owner => <tr key={owner.id} className={selectedId === owner.id ? 'selected' : ''}><th scope="row">{owner.responsibleUserName || '담당자 기록 없음'}{owner.userStatus === 'inactive' && <small>비활성 담당자</small>}</th>
            {[owner.openingBalance, owner.increaseAmount, owner.cancellationAmount, owner.closingBalance, owner.currentBalance].map((amount, index) => <td className="numeric" key={index}>{money(amount)}</td>)}
            <td>{dateTime(owner.updatedAt)}</td><td><button type="button" className="secondary-button" aria-pressed={selectedId === owner.id} onClick={() => update(next => { next.set('selected', owner.id!); next.delete('ledgerPage') })}>원장 보기</button></td></tr>)}
        </tbody></table></div>
        {!data.owners?.length && <p className="empty-state">조회 조건에 맞는 내부미수금 계정이 없습니다.</p>}
        <ListPagination label="담당자 목록 페이지" count={data.totalElements ?? 0} page={page + 1} pageSize={data.size ?? 20} onChange={value => update(next => next.set('page', String(value - 1)))} />
      </section>
    </>}
    {selectedId && <section className="panel table-panel internal-receivable-detail" data-screen="ADM-TIR-002" aria-label="선택 담당자 상세 원장">
      <QueryState loading={ledger.loading} error={ledger.error} correlationId={ledger.correlationId} onRetry={() => void ledger.reload()} />
      {!ledger.loading && !ledger.error && ledger.data && <><div className="ledger-results-heading"><div><h2>{ledger.data.owner?.responsibleUserName || '담당자 기록 없음'} 상세 원장</h2><p>현재 잔액 {money(ledger.data.owner?.currentBalance)} · 전체 필터 결과 {ledger.data.totalElements ?? 0}건 · 증감 {money(ledger.data.amountDelta)}</p></div>
        <button type="button" className="secondary-button" disabled={exporting} onClick={() => void download('ledger')}>{exporting ? '엑셀 생성 중…' : '선택 담당자 원장 전체 엑셀'}</button></div>
        <label>원장 정렬<select aria-label="원장 정렬" value={filters.sort === 'updated_asc' ? 'updated_asc' : 'updated_desc'} onChange={event => update(next => { next.set('sort', event.target.value); next.delete('ledgerPage') })}><option value="updated_desc">반영일 내림차순</option><option value="updated_asc">반영일 오름차순</option></select></label>
        <div className="ledger-table-scroll" tabIndex={0} role="region" aria-label="상세 원장 가로 스크롤"><table className="internal-receivable-entry-table"><thead><tr><th>반영 일시</th><th>거래 유형</th><th>발생 경로</th><th>문서번호·연결</th>{['상품 정산액', '배송비', '증감액', '반영 후 잔액'].map(text => <th className="numeric" key={text}>{text}</th>)}<th>처리자</th><th>메모·취소 사유</th></tr></thead><tbody>
          {ledger.data.items?.map(entry => <tr key={entry.id}><td>{dateTime(entry.occurredAt)}</td><td>{entry.originalLedgerId || ['reversal', 'internal_supply_reversal'].includes(entry.entryType ?? '') ? '취소' : '발생'}</td><td>{entry.channel === 'vehicle_transfer' ? '중앙창고 차량 출고' : entry.channel === 'account_direct_courier' ? '중앙창고 택배' : '기록 없음'}</td>
            <td>{entry.number || '문서번호 기록 없음'}<div className="button-row">{entry.supplyId && <Link target="_blank" rel="noopener noreferrer" to={`/purchase-requests/internal-supplies?selected=${entry.supplyId}`}>출고 상세</Link>}{entry.courierRequestId && <Link target="_blank" rel="noopener noreferrer" to={`/courier/${entry.courierRequestId}`}>택배 요청</Link>}{entry.statementId && entry.supplyId && <Link target="_blank" rel="noopener noreferrer" to={`/purchase-requests/internal-supplies?selected=${entry.supplyId}&statement=1`}>거래명세서</Link>}{entry.originalSupplyId && <Link target="_blank" rel="noopener noreferrer" to={`/purchase-requests/internal-supplies?selected=${entry.originalSupplyId}`}>원거래 {entry.originalNumber || '번호 기록 없음'}</Link>}</div></td>
            {[entry.goodsSettlementAmount, entry.shippingFee, entry.amountDelta, entry.balanceAfter].map((amount, index) => <td className="numeric" key={index}>{money(amount)}</td>)}<td>{entry.actorName || '기록 없음'}</td><td className="ledger-memo">{entry.remark || '기록 없음'}</td></tr>)}
        </tbody></table></div>
        {!ledger.data.items?.length && <p className="empty-state">선택한 조건에 맞는 원장 내역이 없습니다.</p>}
        <ListPagination label="상세 원장 페이지" count={ledger.data.totalElements ?? 0} page={ledgerPage + 1} pageSize={ledger.data.size ?? 20} onChange={value => update(next => next.set('ledgerPage', String(value - 1)))} />
      </>}
    </section>}
  </main>
}
function ReceivableFilters({ value, today, timezone, onApply, onReset }: { value: InternalReceivableFilters; today: string; timezone: string; onApply: (value: InternalReceivableFilters) => void; onReset: () => void }) {
  const [draft, setDraft] = useState(value)
  const owners = usePagedApiQuery<InternalReceivableOwnerRow>(`/api/v1/admin/internal-receivables/report/owners?search=${encodeURIComponent(draft.search)}`)
  const set = (key: keyof InternalReceivableFilters, text: string) => setDraft(previous => ({ ...previous, [key]: text }))
  function quick(which: 'today' | 'month' | 'last') {
    const [year, month] = today.split('-').map(Number)
    const start = which === 'today' ? today : new Date(Date.UTC(year, month - (which === 'last' ? 2 : 1), 1)).toISOString().slice(0, 10)
    const end = which === 'today' ? today : new Date(Date.UTC(year, month - (which === 'last' ? 1 : 0), 0)).toISOString().slice(0, 10)
    setDraft(previous => ({ ...previous, fromDate: start, toDate: end }))
  }
  const input = (key: keyof InternalReceivableFilters, label: string, type = 'text') => <label>{label}<input type={type} value={draft[key]} onChange={event => set(key, event.target.value)} /></label>
  const select = (key: keyof InternalReceivableFilters, label: string, choices: [string, string][]) => <label>{label}<select value={draft[key]} onChange={event => set(key, event.target.value)}>{choices.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
  return <form className="panel ledger-filters" onSubmit={(event: FormEvent) => { event.preventDefault(); onApply(draft) }}><div className="ledger-filter-grid">
    {input('fromDate', '시작일', 'date')}{input('toDate', '종료일', 'date')}
    <label>담당자 이름 검색<CompositionSearchInput value={draft.search} onCommit={text => set('search', text)} label="내부미수금 담당자 검색" placeholder="이름 검색" />
      <select aria-label="내부미수금 담당자 선택" value={draft.ownerId} onChange={event => set('ownerId', event.target.value)}><option value="">전체 담당자</option>{draft.ownerId && !owners.data?.some(owner => owner.responsibleUserId === draft.ownerId) && <option value={draft.ownerId}>선택 담당자</option>}{owners.data?.map(owner => <option key={owner.id} value={owner.responsibleUserId}>{owner.responsibleUserName || '기록 없음'}{owner.userStatus === 'inactive' ? ' (비활성)' : ''}</option>)}</select>
      {owners.error && <small role="alert">담당자 목록 조회 실패 <button type="button" onClick={() => void owners.reload()}>다시 시도</button></small>}
    </label>
    {select('balance', '잔액 구분 (현재 잔액 기준)', [['all', '전체'], ['positive', '미수금 있음'], ['zero', '잔액 0'], ['negative', '음수']])}
    {select('channel', '발생 경로', [['all', '전체'], ['vehicle_transfer', '중앙창고 차량 출고'], ['account_direct_courier', '중앙창고 택배']])}
    {select('entryType', '거래 유형', [['all', '전체'], ['increase', '발생'], ['reversal', '취소']])}{input('number', '출고번호·택배 요청번호')}
  </div><div className="ledger-filter-actions"><div className="button-row"><button type="button" className="secondary-button" onClick={() => quick('today')}>오늘</button><button type="button" className="secondary-button" onClick={() => quick('month')}>이번 달</button><button type="button" className="secondary-button" onClick={() => quick('last')}>지난달</button></div>
    <span className="muted">{timezone} · 원장 반영 일시 · 종료일 전체 포함</span><button type="button" className="secondary-button" onClick={onReset}>초기화</button><button type="submit" className="primary-button" disabled={!draft.fromDate || !draft.toDate || draft.fromDate > draft.toDate}>조회</button></div>
  </form>
}
