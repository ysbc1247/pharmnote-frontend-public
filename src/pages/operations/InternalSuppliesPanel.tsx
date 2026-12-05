import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ApiError, api } from '../../api/client'
import type {
  CentralSupplyConfig,
  InternalSupply,
  InternalSupplyReleaseMode,
  UserSummary,
  StockLocation,
} from '../../api/types'
import { useApiQuery } from '../../api/useApiQuery'
import { usePagedApiQuery } from '../../api/usePagedApiQuery'
import { useAuth } from '../../auth/authContextState'
import '../../styles/source-parity.css'
import { ListPagination } from '../../shared/ListPagination'
import { QueryState } from '../../shared/QueryState'
import { StatusBadge } from '../../shared/StatusBadge'
import { formatCurrency, formatDateTime } from '../../shared/format'
import { InternalSupplyStatementDrawer } from './InternalSupplyStatementDrawer'
import { operationError } from './helpers'

type Action = 'review' | 'return' | 'approve' | 'reverse'

export function InternalSuppliesPanel() {
  const { requestContext, session } = useAuth()
  const timeZone = session?.tenant.timezone ?? 'Asia/Seoul'
  const suppliesQuery = usePagedApiQuery<InternalSupply>('/api/v1/internal-supplies')
  const usersQuery = usePagedApiQuery<UserSummary>('/api/v1/users')
  const locationsQuery = usePagedApiQuery<StockLocation>('/api/v1/stock-locations')
  const locationNames = new Map((locationsQuery.data ?? []).map(location => [location.id, location.name]))
  const locationLabel = (supply: InternalSupply) => supply.toStockLocationId
    ? locationNames.get(supply.toStockLocationId) ?? '차량 정보 없음'
    : '차량 입고 없음'
  const configQuery = useApiQuery<CentralSupplyConfig>('/api/v1/internal-supplies/config')
  const [policySettingsOpen, setPolicySettingsOpen] = useState(false)
  const [params] = useSearchParams()
  const linkedId = params.get('selected')
  const [selectedId, setSelectedId] = useState<string | null>(linkedId)
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [statementId, setStatementId] = useState<string | null>(params.get('statement') === '1' ? linkedId : null)
  const [negativeConfirmationRequired, setNegativeConfirmationRequired] = useState(false)
  const [negativeReasonCode, setNegativeReasonCode] = useState('')
  const [negativeReasonDetail, setNegativeReasonDetail] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [releaseModeFilter, setReleaseModeFilter] = useState('')
  const [salesRepFilter, setSalesRepFilter] = useState('')
  const [vehicleFilter, setVehicleFilter] = useState('')
  const [dateType, setDateType] = useState('requested')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [negativeOnly, setNegativeOnly] = useState(false)
  const [priceChangedOnly, setPriceChangedOnly] = useState(false)
  const supplies = useMemo(() => suppliesQuery.data ?? [], [suppliesQuery.data])
  const users = useMemo(
    () => new Map((usersQuery.data ?? []).map((user) => [user.id, user])),
    [usersQuery.data],
  )
  const filteredSupplies = useMemo(() => supplies.filter((supply) => {
    const query = search.trim().toLowerCase()
    const actor = users.get(supply.salesRepUserId)?.displayName ?? ''
    const destinationName = supply.toStockLocationId ? (locationsQuery.data ?? []).find(location => location.id === supply.toStockLocationId)?.name : '차량 입고 없음'
    const searchable = [supply.internalSupplyNo, actor, destinationName, ...supply.details.flatMap((line) => [line.productNameAbbr, line.productName, line.variantName])].filter(Boolean).join(' ').toLowerCase()
    const filterDate = dateType === 'posted' ? supply.postedAt : supply.submittedAt ?? supply.supplyDate
    const day = filterDate ? dateOnly(filterDate, timeZone) : null
    const hasPriceChange = supply.details.some((line) => line.dispatchUnitPriceSnapshot !== line.suggestedDispatchUnitPriceSnapshot)
    return (!statusFilter || supply.status === statusFilter)
      && (!releaseModeFilter || supply.releaseModeSnapshot === releaseModeFilter)
      && (!salesRepFilter || supply.salesRepUserId === salesRepFilter)
      && (!vehicleFilter || (vehicleFilter === 'none' ? supply.toStockLocationId === null : supply.toStockLocationId === vehicleFilter))
      && (!fromDate || Boolean(day && day >= fromDate))
      && (!toDate || Boolean(day && day <= toDate))
      && (!query || searchable.includes(query))
      && (!negativeOnly || supply.negativeStockConfirmed)
      && (!priceChangedOnly || hasPriceChange)
  }), [negativeOnly, priceChangedOnly, releaseModeFilter, salesRepFilter, search, statusFilter, supplies, users, locationsQuery.data, vehicleFilter, dateType, fromDate, toDate, timeZone])
  const linkedSupply = useApiQuery<InternalSupply>(linkedId ? `/api/v1/internal-supplies/${encodeURIComponent(linkedId)}` : null)
  const selected = supplies.find(supply => supply.id === selectedId) ?? (selectedId === linkedId ? linkedSupply.data : null)
  useEffect(() => { setSelectedId(linkedId); setStatementId(params.get('statement') === '1' ? linkedId : null) }, [linkedId, params])
  const pages = Math.max(1, Math.ceil(filteredSupplies.length / 5))
  const currentPage = Math.min(page, pages)
  const rows = filteredSupplies.slice((currentPage - 1) * 5, currentPage * 5)
  useEffect(() => { setPage(1) }, [statusFilter, releaseModeFilter, salesRepFilter, search, negativeOnly, priceChangedOnly, vehicleFilter, dateType, fromDate, toDate])
  const metrics = useMemo(() => ({
    submitted: supplies.filter((supply) => supply.status === 'submitted').length,
    reviewing: supplies.filter((supply) => supply.status === 'admin_reviewing').length,
    returned: supplies.filter((supply) => supply.status === 'returned').length,
    posted: supplies.filter((supply) => supply.status === 'posted' && isToday(supply.postedAt ?? supply.supplyDate, timeZone)).length,
    negative: supplies.filter((supply) => supply.negativeStockConfirmed).length,
  }), [supplies, timeZone])
  const loading = linkedSupply.loading || suppliesQuery.loading || usersQuery.loading || configQuery.loading || locationsQuery.loading
  const queryError = linkedSupply.error ?? suppliesQuery.error ?? usersQuery.error ?? configQuery.error ?? locationsQuery.error

  const runAction = async (action: Action) => {
    if (!requestContext || !selected || saving) return
    setSaving(true)
    setError(null)
    setMessage(null)
    try {
      const idempotencyKey = crypto.randomUUID()
      const options = { expectedVersion: selected.version, idempotencyKey }
      if (action === 'review') {
        await api.post(`/api/v1/admin/internal-supplies/${selected.id}/review`, requestContext, undefined, options)
      } else if (action === 'return') {
        await api.post(`/api/v1/admin/internal-supplies/${selected.id}/return`, requestContext, { reason: reason.trim() }, options)
      } else if (action === 'approve') {
        await api.post(
          `/api/v1/admin/internal-supplies/${selected.id}/approve`,
          requestContext,
          negativeConfirmationRequired
            ? {
                negativeStockConfirmed: true,
                negativeStockReasonCode: negativeReasonCode,
                negativeStockReasonDetail: negativeReasonDetail.trim(),
              }
            : undefined,
          options,
        )
      } else {
        await api.post(`/api/v1/admin/internal-supplies/${selected.id}/reversal`, requestContext, { reason: reason.trim() }, { idempotencyKey })
      }
      setReason('')
      setNegativeConfirmationRequired(false)
      setNegativeReasonCode('')
      setNegativeReasonDetail('')
      setMessage(actionMessage(action))
      setStatementId(null)
      await suppliesQuery.reload()
    } catch (caught) {
      if (action === 'approve' && caught instanceof ApiError && caught.code === 'SUPPLY-004') {
        setNegativeConfirmationRequired(true)
        setError('중앙창고 재고가 부족합니다. 실물 재고를 재확인하고 사유를 남긴 뒤 다시 승인하세요.')
        return
      }
      setError(caught instanceof ApiError && caught.code === 'SUPPLY-002'
        ? '다른 관리자가 먼저 처리했습니다. 최신 상태를 다시 불러왔습니다.'
        : operationError(caught, '내부 출고 상태를 변경하지 못했습니다.'))
      await suppliesQuery.reload()
    } finally {
      setSaving(false)
    }
  }

  const loadStatement = () => {
    if (!selected || saving) return
    setStatementId(selected.id)
  }

  const updatePolicy = async (releaseMode: InternalSupplyReleaseMode) => {
    if (!requestContext || !configQuery.data || saving || releaseMode === configQuery.data.releaseMode) return
    setSaving(true)
    setError(null)
    try {
      await api.put<CentralSupplyConfig, { releaseMode: InternalSupplyReleaseMode; reason: string }>(
        '/api/v1/admin/internal-supplies/config',
        requestContext,
        { releaseMode, reason: '관리자 운영 정책 변경' },
        { expectedVersion: configQuery.data.policyVersion },
      )
      setMessage('새로 작성하는 출고부터 변경한 정책이 적용됩니다.')
      await configQuery.reload()
    } catch (caught) {
      setError(operationError(caught, '출고 승인 정책을 변경하지 못했습니다.'))
      await configQuery.reload()
    } finally {
      setSaving(false)
    }
  }

  return <section className="operations-section internal-supply-admin" data-screen="ADM-ISH-001">
    <QueryState
      correlationId={suppliesQuery.correlationId}
      error={queryError}
      loading={loading}
      onRetry={() => void Promise.all([suppliesQuery.reload(), linkedSupply.reload(), usersQuery.reload(), configQuery.reload(), locationsQuery.reload()])}
    />
    {!loading && !queryError && <>
      <section className="panel internal-supply-policy" aria-label="중앙창고 출고 승인 정책" data-screen="ADM-CFG-ISH-001">
        <div className="internal-supply-policy-current"><span>신규 출고 승인 방식</span><strong>{configQuery.data?.releaseMode === 'immediate' ? '즉시출고' : '관리자 승인 후 출고'}</strong><button className="secondary-button" aria-expanded={policySettingsOpen} aria-controls="internal-supply-policy-settings" disabled={saving} onClick={() => setPolicySettingsOpen(open => !open)} type="button">{policySettingsOpen ? '설정 닫기' : '승인 방식 설정'}</button></div>
        {policySettingsOpen && <div id="internal-supply-policy-settings" className="internal-supply-policy-settings">
          <p>새로 작성하는 출고부터 적용됩니다. 이미 작성한 초안은 당시 정책을 유지합니다.</p>
          <div className="segmented-control" aria-label="출고 승인 방식">
            <button className={configQuery.data?.releaseMode === 'immediate' ? 'active' : ''} disabled={saving} onClick={() => void updatePolicy('immediate')} type="button">즉시출고</button>
            <button className={configQuery.data?.releaseMode === 'admin_approval' ? 'active' : ''} disabled={saving} onClick={() => void updatePolicy('admin_approval')} type="button">관리자 승인 후 출고</button>
          </div>
        </div>}
      </section>

      {(message || error) && <div className={error ? 'form-error' : 'success-banner'} role="status">{error ?? message}</div>}

      <section className="internal-supply-metrics" aria-label="중앙창고 출고 요약">
        <Metric active={statusFilter === 'submitted'} count={metrics.submitted} label="승인 대기" note="담당자 제출 · 검토 전" onClick={() => setStatusFilter(statusFilter === 'submitted' ? '' : 'submitted')} symbol="◔" />
        <Metric active={statusFilter === 'admin_reviewing'} count={metrics.reviewing} label="검토 중" note="관리자 선점 상태" onClick={() => setStatusFilter(statusFilter === 'admin_reviewing' ? '' : 'admin_reviewing')} symbol="✎" />
        <Metric active={statusFilter === 'returned'} count={metrics.returned} label="반려 · 담당자 수정 대기" note="Mobile 재요청 대기" onClick={() => setStatusFilter(statusFilter === 'returned' ? '' : 'returned')} symbol="↩" />
        <Metric active={statusFilter === 'posted'} count={metrics.posted} label="오늘 출고 완료" note="재고·미수금 확정" onClick={() => setStatusFilter(statusFilter === 'posted' ? '' : 'posted')} symbol="✓" />
        <Metric active={negativeOnly} count={metrics.negative} label="음수재고 확인 필요" note="재고조정 대상" onClick={() => setNegativeOnly((value) => !value)} symbol="⚠" />
      </section>

      <fieldset className="internal-supply-filters" aria-label="중앙창고 출고 필터" disabled={saving}>
        <label>상태<select aria-label="상태" onChange={(event) => setStatusFilter(event.target.value)} value={statusFilter}><option value="">전체</option><option value="draft">초안</option><option value="submitted">승인 대기</option><option value="admin_reviewing">관리자 검토 중</option><option value="returned">반려 · 담당자 수정 대기</option><option value="posted">출고 완료</option><option value="reversed">역분개 완료</option></select></label>
        <label>작성 당시 승인 방식<select aria-label="작성 당시 승인 방식" onChange={(event) => setReleaseModeFilter(event.target.value)} value={releaseModeFilter}><option value="">전체</option><option value="immediate">즉시출고</option><option value="admin_approval">관리자 승인 후 출고</option></select></label>
        <label>담당자<select aria-label="담당자" onChange={(event) => setSalesRepFilter(event.target.value)} value={salesRepFilter}><option value="">전체</option>{Array.from(users.entries()).map(([id, user]) => <option key={id} value={id}>{user.displayName}</option>)}</select></label>
        <label>도착 차량<select aria-label="도착 차량" value={vehicleFilter} onChange={event => setVehicleFilter(event.target.value)}><option value="">전체 차량</option><option value="none">차량 입고 없음</option>{(locationsQuery.data ?? []).filter(location => location.locationType === 'sales_rep_vehicle' || supplies.some(supply => supply.toStockLocationId === location.id)).map(location => <option key={location.id} value={location.id}>{location.name}</option>)}</select></label>
        <label>조회 날짜<select aria-label="조회 날짜 기준" value={dateType} onChange={event => setDateType(event.target.value)}><option value="requested">요청일</option><option value="posted">출고일</option></select></label>
        <label>시작일<input aria-label="출고 조회 시작일" type="date" max={toDate || undefined} value={fromDate} onChange={event => setFromDate(event.target.value)} /></label>
        <label>종료일<input aria-label="출고 조회 종료일" type="date" min={fromDate || undefined} value={toDate} onChange={event => setToDate(event.target.value)} /></label>
        <label className="internal-supply-search">검색<input type="search" aria-label="검색" onChange={(event) => setSearch(event.target.value)} placeholder="요청번호 · 담당자 · 차량 · 제품명" value={search} /></label>
        <label className="internal-supply-check"><input checked={negativeOnly} onChange={(event) => setNegativeOnly(event.target.checked)} type="checkbox" />음수재고 발생만</label>
        <label className="internal-supply-check"><input checked={priceChangedOnly} onChange={(event) => setPriceChangedOnly(event.target.checked)} type="checkbox" />단가수정 발생만</label>
        <button onClick={() => { setStatusFilter(''); setReleaseModeFilter(''); setSalesRepFilter(''); setSearch(''); setNegativeOnly(false); setPriceChangedOnly(false); setVehicleFilter(''); setDateType('requested'); setFromDate(''); setToDate('') }} type="button">필터 초기화</button>
      </fieldset>

      <div className={`internal-supply-review-layout ${selected ? 'with-detail' : 'list-only'}`}>
        <section className="panel table-panel internal-supply-history" aria-label="내부 출고 이력">
          <header className="internal-supply-panel-heading">
            <div><p className="eyebrow">운영 이력</p><h2>중앙창고 출고</h2></div>
            <span>{filteredSupplies.length}건</span>
          </header>
          <QueryState empty={filteredSupplies.length === 0} emptyDescription={supplies.length === 0 ? '담당자가 중앙창고 출고를 작성하면 이곳에서 검토할 수 있습니다.' : '검색 조건과 필터를 바꿔 다시 확인해 주세요.'} emptyTitle={supplies.length === 0 ? '내부 출고 이력이 없습니다.' : '조건에 맞는 출고가 없습니다.'} error={null} loading={false} onRetry={() => void suppliesQuery.reload()} />
          {filteredSupplies.length > 0 && <table aria-label="중앙창고 출고 요청 목록">
            <thead><tr><th>요청번호</th><th>처리 방식</th><th>담당자 / 차량</th><th>요청 / 확정 시각</th><th>품목 / 낱개</th><th className="numeric">담당자 내부매입액</th><th>단가수정</th><th>음수재고</th><th>상태</th><th>처리자</th><th>작업</th></tr></thead>
            <tbody>{rows.map((supply) => { const priceChanges = supply.details.filter((line) => line.dispatchUnitPriceSnapshot !== line.suggestedDispatchUnitPriceSnapshot).length; const quantity = supply.details.reduce((total, line) => total + line.quantity, 0); return <tr className={selected?.id === supply.id ? 'selected' : ''} key={supply.id} onClick={() => { if (saving) return; setReason(''); setSelectedId(supply.id); setStatementId(null); setError(null); setMessage(null); setNegativeConfirmationRequired(false); setNegativeReasonCode(''); setNegativeReasonDetail('') }}>
              <td><strong>{supply.internalSupplyNo}</strong><small>수정 {supply.revisionNo}차</small></td>
              <td>{supply.releaseModeSnapshot === 'immediate' ? '담당자 Mobile · 즉시출고' : '담당자 Mobile · 관리자 승인'}</td>
              <td><strong>{users.get(supply.salesRepUserId)?.displayName ?? '담당자 정보 없음'}</strong><small>{locationLabel(supply)}</small></td>
              <td>{formatDateTime(supply.submittedAt ?? supply.supplyDate)}<small>{supply.postedAt ? `확정 ${formatDateTime(supply.postedAt)}` : '확정 전'}</small></td>
              <td>{supply.details.length}품목 / {quantity}개</td>
              <td className="numeric strong">{formatCurrency(supply.totalValue)}</td>
              <td>{priceChanges ? `${priceChanges}품목 수정` : '없음'}</td>
              <td>{supply.negativeStockConfirmed ? '발생 · 확인 완료' : '없음'}</td>
              <td><StatusBadge status={supply.status} /></td>
              <td>{users.get(supply.reviewedByUserId ?? supply.postedByUserId ?? supply.salesRepUserId)?.displayName ?? '—'}</td>
              <td><button disabled={saving} onClick={() => { setReason(''); setSelectedId(supply.id) }} type="button">{supply.status === 'submitted' ? '검토/승인' : '상세 보기'}</button></td>
            </tr> })}</tbody>
          </table>}
          <ListPagination label="중앙출고 목록 페이지" count={filteredSupplies.length} page={currentPage} pageSize={5} onChange={setPage} />
        </section>

        {selected && <aside className="panel internal-supply-review" data-screen={reviewScreen(selected.status)}>
          <button className="secondary-button source-list-back" disabled={saving} onClick={() => { setSelectedId(null); setStatementId(null); setError(null); setReason('') }} type="button">← 출고 목록</button>
          <div className="internal-supply-review-heading">
            <div><p className="eyebrow">출고 상세</p><h2>{selected.internalSupplyNo}</h2></div>
            <StatusBadge status={selected.status} />
          </div>
          <dl className="internal-supply-facts">
            <div><dt>담당자</dt><dd>{users.get(selected.salesRepUserId)?.displayName ?? '담당자 정보 없음'}</dd></div>
            <div><dt>승인 방식</dt><dd>{releaseModeLabel(selected.releaseModeSnapshot)}</dd></div>
            <div><dt>작성/제출</dt><dd>{formatDateTime(selected.submittedAt ?? selected.supplyDate)}</dd></div>
            <div><dt>총 출고액</dt><dd>{formatCurrency(selected.totalValue)}</dd></div>
          </dl>
          {selected.returnReason && <div className="internal-supply-return-note"><strong>반려 사유</strong><p>{selected.returnReason}</p></div>}
          {selected.negativeStockConfirmed && <div className="negative-stock-evidence"><strong>마이너스 재고 확인 완료</strong><p>{selected.negativeStockReasonCode} · {selected.negativeStockReasonDetail ?? '상세 사유 없음'}</p></div>}
          <div className="internal-supply-lines">
            <h3>출고 품목</h3>
            {selected.details.map((line) => <div key={line.id}>
              <span><strong>{line.productNameAbbr ?? line.productName ?? '상품 정보 없음'}</strong>{line.variantName && <small>{line.variantName}{line.specification ? ` · ${line.specification}` : ''}</small>}</span>
              <strong>{line.quantity}개 · {formatCurrency(line.dispatchUnitPriceSnapshot)}</strong>
              {line.dispatchUnitPriceSnapshot !== line.suggestedDispatchUnitPriceSnapshot && <small>제안가 {formatCurrency(line.suggestedDispatchUnitPriceSnapshot)} · {line.dispatchPriceChangeReasonCode}</small>}
            </div>)}
          </div>
          {selected.status === 'submitted' && <button className="primary-button" disabled={saving} onClick={() => void runAction('review')} type="button">내가 검토 시작</button>}
          {selected.status === 'admin_reviewing' && <>
            <p className="review-claim-note">검토자: {users.get(selected.reviewedByUserId ?? '')?.displayName ?? '현재 관리자'}</p>
            {negativeConfirmationRequired && <div className="negative-stock-evidence" data-screen="ADM-ISH-003">
              <strong>중앙창고 마이너스 재고 재확인</strong>
              <p>승인 후 중앙창고 수량이 음수가 됩니다. 실물 재고와 출고 필요성을 확인한 근거가 감사 이력에 남습니다.</p>
              <label>재확인 사유
                <select aria-label="마이너스 재고 재확인 사유" onChange={(event) => setNegativeReasonCode(event.target.value)} value={negativeReasonCode}>
                  <option value="">선택하세요</option>
                  <option value="physical_stock_verified">실물재고 확인</option>
                  <option value="opening_stock_missing">기초재고 미등록</option>
                  <option value="inbound_delay">입고등록 지연</option>
                  <option value="other">기타</option>
                </select>
              </label>
              <label>상세 근거<textarea aria-label="마이너스 재고 상세 근거" onChange={(event) => setNegativeReasonDetail(event.target.value)} rows={3} value={negativeReasonDetail} /></label>
            </div>}
            <label>반려 또는 취소 사유<textarea onChange={(event) => setReason(event.target.value)} rows={3} value={reason} /></label>
            <div className="internal-supply-actions">
              <button className="secondary-button" disabled={saving || !reason.trim()} onClick={() => void runAction('return')} type="button">담당자에게 반려</button>
              <button className="primary-button" disabled={saving || (negativeConfirmationRequired && (!negativeReasonCode || !negativeReasonDetail.trim()))} onClick={() => void runAction('approve')} type="button">{negativeConfirmationRequired ? '마이너스 재고 확인 후 승인' : '출고 승인'}</button>
            </div>
          </>}
          {selected.status === 'posted' && <>
            <button className="secondary-button" disabled={saving} onClick={() => void loadStatement()} type="button">거래명세서 보기</button>
            <label>연결 취소 사유<textarea onChange={(event) => setReason(event.target.value)} rows={3} value={reason} /></label>
            <button className="danger-button" disabled={saving || !reason.trim()} onClick={() => void runAction('reverse')} type="button">출고·내부미수금 함께 취소</button>
          </>}
          {selected.status === 'reversed' && <p className="completed-operation">연결된 출고, 재고, 내부미수금이 취소되었습니다.</p>}
        </aside>}
      </div>

      {statementId && statementId === selectedId && <InternalSupplyStatementDrawer key={statementId} requestId={statementId} onClose={() => setStatementId(null)} />}
    </>}
  </section>
}

function releaseModeLabel(mode: InternalSupplyReleaseMode) {
  return mode === 'immediate' ? '즉시출고' : '관리자 승인 후 출고'
}

function Metric({ active, symbol, label, count, note, onClick }: { active: boolean; symbol: string; label: string; count: number; note: string; onClick: () => void }) {
  return <button aria-pressed={active} className={active ? 'active' : ''} onClick={onClick} type="button"><span aria-hidden="true">{symbol}</span><span><strong>{label}</strong><small>{note}</small></span><b>{count}</b></button>
}

function isToday(value: string, timeZone: string) {
  const formatter = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return false
  const day = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : formatter.format(date)
  return day === formatter.format(new Date())
}

function actionMessage(action: Action) {
  if (action === 'review') return '검토를 시작했습니다. 다른 관리자는 이 요청을 처리할 수 없습니다.'
  if (action === 'return') return '사유와 함께 담당자에게 반려했습니다.'
  if (action === 'approve') return '출고·차량 입고·내부미수금·거래명세서를 한 번에 반영했습니다.'
  return '출고와 연결된 내부미수금을 함께 취소했습니다.'
}

function reviewScreen(status: string) {
  if (status === 'submitted') return 'ADM-ISH-002'
  if (status === 'admin_reviewing') return 'ADM-ISH-003'
  if (status === 'returned') return 'ADM-ISH-004'
  if (status === 'posted') return 'ADM-ISH-005'
  if (status === 'reversed') return 'ADM-ISH-007'
  return 'ADM-ISH-001'
}

function dateOnly(value: string, timeZone: string) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  const date = new Date(value)
  return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date) : null
}
