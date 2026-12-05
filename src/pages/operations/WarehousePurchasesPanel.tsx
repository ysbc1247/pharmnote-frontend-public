import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, ApiError } from '../../api/client'
import type { CreatePurchaseRequest, ReversePurchaseRequest } from '../../api/generated'
import type { Product, Purchase, StockLocation, Supplier, UserSummary } from '../../api/types'
import { useApiPagedQuery } from '../../api/useApiPagedQuery'
import { useApiQuery } from '../../api/useApiQuery'
import { useAuth } from '../../auth/authContextState'
import { QueryState } from '../../shared/QueryState'
import { StatusBadge } from '../../shared/StatusBadge'
import { ListPagination } from '../../shared/ListPagination'
import { useDialogFocus } from '../../shared/useDialogFocus'
import { formatCurrency, formatDate, formatDateTime, formatNumber } from '../../shared/format'
import { today } from './helpers'
import { purchaseLineView, purchaseRequestLine, purchaseUnits, type WarehouseDraft, type WarehouseLine } from './warehousePurchaseModel'
import './warehousePurchases.css'

const emptyDraft = (): WarehouseDraft => ({ supplierId: '', locationId: '', purchaserUserId: '', transactionDate: today(), note: '', lines: [] })
export function WarehousePurchasesPanel() {
  const { session, requestContext } = useAuth()
  return <WarehouseWorkspace key={`${requestContext?.tenantSubdomain}:${session?.user.id}`} />
}
function WarehouseWorkspace() {
  const { session, requestContext, hasRole } = useAuth()
  const [params, setParams] = useSearchParams()
  const mode = params.get('purchase') ?? 'list'
  const creating = mode === 'new'
  const detailId = mode !== 'list' && !creating ? mode : null
  const storageKey = `pharmnote.warehouse-draft:${requestContext?.tenantSubdomain}:${session?.user.id}`
  const [restored, setRestored] = useState(false)
  const [draft, setDraft] = useState<WarehouseDraft>(() => {
    try { const saved = JSON.parse(sessionStorage.getItem(storageKey) ?? 'null'); if (saved && Array.isArray(saved.lines) && typeof saved.transactionDate === 'string' && typeof saved.supplierId === 'string') return saved as WarehouseDraft } catch { /* Invalid local drafts never replace a blank form. */ }
    return emptyDraft()
  })
  const [storageError, setStorageError] = useState(false)
  useEffect(() => {
    try {
      if (draft.lines.length || draft.supplierId || draft.note) sessionStorage.setItem(storageKey, JSON.stringify(draft))
      else sessionStorage.removeItem(storageKey)
      setStorageError(false)
    } catch { setStorageError(true) }
  }, [draft, storageKey])
  useEffect(() => { try { setRestored(Boolean(sessionStorage.getItem(storageKey))) } catch { setStorageError(true) } }, [storageKey])
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => { if (storageError && (draft.lines.length || draft.note)) { event.preventDefault(); event.returnValue = '' } }
    window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn)
  }, [draft.lines.length, draft.note, storageError])
  useEffect(() => {
    if (!creating || !storageError || (!draft.lines.length && !draft.note && !draft.supplierId)) return
    const guard = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target.closest('a[href], [role="tab"]') : null
      if (!target || target.closest('.warehouse-workspace')) return
      if (!window.confirm('임시 보관이 불가능합니다. 입력을 잃을 수 있습니다. 이동할까요?')) { event.preventDefault(); event.stopPropagation() }
    }
    document.addEventListener('click', guard, true)
    return () => document.removeEventListener('click', guard, true)
  }, [creating, storageError, draft.lines.length, draft.note, draft.supplierId])
  const purchasesQuery = useApiPagedQuery<Purchase>('/api/v1/purchases?size=100')
  const suppliersQuery = useApiPagedQuery<Supplier>('/api/v1/suppliers?size=100')
  const productsQuery = useApiPagedQuery<Product>('/api/v1/products?size=100')
  const locationsQuery = useApiPagedQuery<StockLocation>('/api/v1/stock-locations?size=100')
  const usersQuery = useApiPagedQuery<UserSummary>('/api/v1/users?size=100')
  const detailQuery = useApiQuery<Purchase>(detailId ? `/api/v1/purchases/${encodeURIComponent(detailId)}` : null)
  const [savedDetail, setSavedDetail] = useState<Purchase | null>(null)
  const [saveComparison, setSaveComparison] = useState<{ id: string; expected: number; actual: number } | null>(null)
  const [search, setSearch] = useState(params.get('purchaseSearch') ?? '')
  const [page, setPage] = useState(Number(params.get('purchasePage')) || 1)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [supplierChange, setSupplierChange] = useState<string | null>(null)
  const [action, setAction] = useState<'post' | 'reverse' | null>(null)
  const [reverseReason, setReverseReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [validated, setValidated] = useState(false)
  const [dateChanged, setDateChanged] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const pending = useRef(false)
  const mounted = useRef(true)
  const currentDetail = useRef(detailId)
  currentDetail.current = detailId
  const reversal = useRef<ReversePurchaseRequest | null>(null)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => { setAction(null); setReverseReason(''); reversal.current = null; setError(null) }, [detailId])
  const products = productsQuery.data ?? []
  const suppliers = suppliersQuery.data ?? []
  const locations = locationsQuery.data ?? []
  const users = usersQuery.data ?? []
  const supplier = suppliers.find(item => item.id === draft.supplierId)
  const views = draft.lines.map(line => purchaseLineView(line, supplier, products, draft.transactionDate))
  const previewTotal = views.reduce((sum, view) => sum + (view.amount ?? 0), 0)
  const headerErrors = {
    supplierId: !suppliers.some(item => item.id === draft.supplierId && item.status === 'active') ? '매입처를 선택해 주세요.' : null,
    locationId: !locations.some(item => item.id === draft.locationId && item.locationType === 'central_warehouse' && item.status === 'active') ? '입고 중앙창고를 선택해 주세요.' : null,
    purchaserUserId: !users.some(item => item.id === draft.purchaserUserId && ['admin', 'sales_rep'].includes(item.role)) ? '구매 담당자를 선택해 주세요.' : null,
    transactionDate: !/^\d{4}-\d{2}-\d{2}$/.test(draft.transactionDate) ? '입고일을 입력해 주세요.' : null,
  }
  const controlsLocked = busy || Boolean(draft.attempt)
  const readError = suppliersQuery.error ?? productsQuery.error ?? locationsQuery.error ?? usersQuery.error
  const loading = suppliersQuery.loading || productsQuery.loading || locationsQuery.loading || usersQuery.loading
  const selected = detailQuery.data ?? (savedDetail?.id === detailId ? savedDetail : null)
  const update = (patch: Partial<WarehouseDraft>) => { if (!controlsLocked) { setDraft(current => ({ ...current, ...patch })); setError(null) } }
  const updateLine = (key: string, patch: Partial<WarehouseLine>) => update({ lines: draft.lines.map(line => line.key === key ? { ...line, ...patch } : line) })
  const navigate = (next: string) => {
    if (pending.current) return
    if (creating && storageError && (draft.lines.length || draft.note) && !window.confirm('임시 보관이 불가능합니다. 입력을 잃을 수 있습니다. 이동할까요?')) return
    setParams(current => { const nextParams = new URLSearchParams(current); if (next === 'list') nextParams.delete('purchase'); else nextParams.set('purchase', next); nextParams.set('purchaseSearch', search); nextParams.set('purchasePage', String(page)); return nextParams })
    setError(null); setMessage(null)
  }
  const create = async (event: FormEvent) => {
    event.preventDefault()
    if (pending.current || !requestContext) return
    setValidated(true); setError(null)
    if (!draft.attempt && (loading || readError || Object.values(headerErrors).some(Boolean) || !draft.lines.length || views.some(view => view.error))) return setError('기본정보와 상품별 안내를 확인해 주세요. 입력한 값은 유지됩니다.')
    const attempt = draft.attempt ?? { body: { supplierId: draft.supplierId, stockLocationId: draft.locationId, purchaserUserId: draft.purchaserUserId, transactionDate: draft.transactionDate, note: draft.note.trim() || null, lines: draft.lines.map(purchaseRequestLine), idempotencyKey: crypto.randomUUID() }, previewTotal }
    setDraft(current => ({ ...current, attempt }))
    pending.current = true; setBusy(true)
    try {
      const response = await api.post<Purchase, CreatePurchaseRequest>('/api/v1/purchases', requestContext, attempt.body, { idempotencyKey: attempt.body.idempotencyKey })
      if (!mounted.current) return
      setSavedDetail(response.data); setSaveComparison({ id: response.data.id, expected: attempt.previewTotal, actual: response.data.totalAmount })
      setDraft(emptyDraft()); setRestored(false); setValidated(false); setDateChanged(false)
      setParams(current => { const next = new URLSearchParams(current); next.set('purchase', response.data.id); return next })
      setMessage('입고 초안을 저장했습니다. 전체 상품을 검토한 뒤 재고 입고를 확정해 주세요.')
      void purchasesQuery.reload()
    } catch (caught) {
      if (!mounted.current) return
      setError(errorMessage(caught, '저장 결과를 확인하지 못했습니다. 입력을 보관했으며 같은 내용으로 재시도할 수 있습니다.'))
      if (caught instanceof ApiError && caught.status >= 400 && caught.status < 500 && caught.status !== 409) setDraft(current => ({ ...current, attempt: undefined }))
    } finally { pending.current = false; if (mounted.current) setBusy(false) }
  }
  const mutate = async () => {
    if (!requestContext || !selected || selected.originalTransactionId || pending.current || !action || (action === 'reverse' && !reverseReason.trim())) return
    const id = selected.id; pending.current = true; setBusy(true); setError(null)
    try {
      let response
      if (action === 'post') response = await api.post<Purchase, undefined>(`/api/v1/purchases/${id}/post`, requestContext)
      else {
        reversal.current ??= { reason: reverseReason.trim(), idempotencyKey: crypto.randomUUID() }
        response = await api.post<Purchase, ReversePurchaseRequest>(`/api/v1/purchases/${id}/reversal`, requestContext, reversal.current)
      }
      if (!mounted.current || currentDetail.current !== id) return
      // Reversal returns its correction transaction; always reload the originally selected receipt.
      if (action === 'post') setSavedDetail(response.data)
      setAction(null); reversal.current = null; setReverseReason(''); setMessage(action === 'post' ? '재고 입고를 확정했습니다.' : '입고 취소를 기록했습니다.')
      void detailQuery.reload(); void purchasesQuery.reload()
    } catch (caught) { if (mounted.current && currentDetail.current === id) setError(errorMessage(caught, '처리 결과를 확인하지 못했습니다. 같은 내용으로 다시 시도해 주세요.')) }
    finally { pending.current = false; if (mounted.current) setBusy(false) }
  }
  const supplierName = (id: string) => suppliers.find(item => item.id === id)?.name ?? '매입처 정보 없음'
  const userName = (id?: string | null) => users.find(item => item.id === id)?.displayName ?? '담당자 정보 없음'
  const needle = search.trim().toLocaleLowerCase('ko-KR')
  const filtered = (purchasesQuery.data ?? []).filter(item => item.purchaseType !== 'courier_direct' && (!needle || [supplierName(item.supplierId), item.transactionDate, item.note, userName(item.purchaserUserId)].some(value => value?.toLocaleLowerCase('ko-KR').includes(needle))))
  const currentPage = Math.min(page, Math.max(1, Math.ceil(filtered.length / 20)))
  if (!hasRole('admin')) return <p role="alert">관리자만 창고 입고를 처리할 수 있습니다.</p>
  return <section className="warehouse-workspace" data-screen={`QA62-${creating ? 'CREATE' : detailId ? 'DETAIL' : 'LIST'}`}>
    <header className="warehouse-heading"><div><h2>{creating ? '새 입고 등록' : detailId ? selected?.originalTransactionId ? '입고 취소 기록' : '입고 상세' : '창고 입고 목록'}</h2><p>{creating ? '기본정보와 전체 상품을 함께 초안으로 저장합니다. 저장만으로 재고가 증가하지 않습니다.' : detailId ? '전체 상품과 금액을 확인하고 상태에 맞는 업무를 처리합니다.' : '입고 내역을 검색하고 상세에서 전체 상품을 확인합니다.'}</p></div>{mode === 'list' ? <button type="button" className="primary-button" onClick={() => navigate('new')}>새 입고 등록</button> : <button type="button" disabled={busy} className="secondary-button" onClick={() => navigate('list')}>← 입고 목록</button>}</header>
    {message && <p className="success-banner" role="status">{message}</p>}
    <QueryState loading={loading} error={readError} onRetry={() => void Promise.all([suppliersQuery.reload(), productsQuery.reload(), locationsQuery.reload(), usersQuery.reload()])} />
    {mode === 'list' && <><label className="warehouse-search">입고 검색<input value={search} type="search" placeholder="매입처 · 담당자 · 입고일 · 메모" onChange={event => { setSearch(event.target.value); setPage(1) }} /></label><QueryState loading={purchasesQuery.loading} error={purchasesQuery.error} correlationId={purchasesQuery.correlationId} onRetry={() => void purchasesQuery.reload()} />{!purchasesQuery.loading && !purchasesQuery.error && <><div className="warehouse-table-wrap"><table><thead><tr><th>입고일</th><th>매입처</th><th>구매 담당자</th><th>품목</th><th>상태</th><th>매입금액</th><th>보기</th></tr></thead><tbody>{filtered.slice((currentPage - 1) * 20, currentPage * 20).map(item => <tr key={item.id}><td>{formatDate(item.transactionDate)}</td><td><strong>{supplierName(item.supplierId)}</strong></td><td>{userName(item.purchaserUserId)}</td><td>{item.details.length}개</td><td>{item.originalTransactionId ? <strong>입고 취소 기록</strong> : <StatusBadge status={item.status} />}</td><td>{formatCurrency(item.totalAmount)}{item.originalTransactionId && <small>취소 금액</small>}</td><td><button className="secondary-button" type="button" onClick={() => navigate(item.id)} aria-label={`${supplierName(item.supplierId)} ${item.transactionDate} ${item.originalTransactionId ? '입고 취소 기록' : '입고 상세'} 보기`}>상세 보기</button></td></tr>)}</tbody></table>{!filtered.length && <p className="warehouse-empty">표시할 입고가 없습니다.</p>}</div><ListPagination count={filtered.length} page={currentPage} pageSize={20} onChange={setPage} label="창고 입고 페이지" /></>}</>}
    {creating && <form onSubmit={create} noValidate>
      {(restored || draft.lines.length > 0) && <p className="warehouse-notice">이 회사·사용자의 입력은 현재 브라우저 탭에 임시 보관됩니다. 복원된 상품·단가·사용 가능 여부는 최신 조회 결과로 다시 확인합니다.</p>}{storageError && <p role="alert" className="form-error">임시 보관 공간을 사용할 수 없습니다. 이 화면을 떠나기 전에 저장해 주세요.</p>}
      <fieldset className="warehouse-header-fields" disabled={controlsLocked || loading || Boolean(readError)}><legend>기본정보</legend><label>매입처<select value={draft.supplierId} onChange={event => { if (draft.lines.length) setSupplierChange(event.target.value); else update({ supplierId: event.target.value }) }}><option value="">매입처 선택</option>{suppliers.filter(item => item.status === 'active').map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>{validated && headerErrors.supplierId && <small className="field-error">{headerErrors.supplierId}</small>}</label><label>입고 중앙창고<select value={draft.locationId} onChange={event => update({ locationId: event.target.value })}><option value="">창고 선택</option>{locations.filter(item => item.status === 'active' && item.locationType === 'central_warehouse').map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>{validated && headerErrors.locationId && <small className="field-error">{headerErrors.locationId}</small>}</label><label>구매 담당자<select value={draft.purchaserUserId} onChange={event => update({ purchaserUserId: event.target.value })}><option value="">담당자 선택</option>{users.filter(item => ['admin', 'sales_rep'].includes(item.role)).map(item => <option key={item.id} value={item.id}>{item.displayName}</option>)}</select>{validated && headerErrors.purchaserUserId && <small className="field-error">{headerErrors.purchaserUserId}</small>}</label><label>입고일<input type="date" value={draft.transactionDate} onChange={event => { update({ transactionDate: event.target.value }); if (draft.lines.length) setDateChanged(true) }} />{validated && headerErrors.transactionDate && <small className="field-error">{headerErrors.transactionDate}</small>}</label><label className="warehouse-note">메모<textarea rows={2} maxLength={1000} value={draft.note} onChange={event => update({ note: event.target.value })} /></label></fieldset>
      {dateChanged && <p className="warehouse-notice" role="status">입고일을 변경해 해당 날짜의 단가와 합계를 다시 계산했습니다. 저장 전 상품별 적용단가를 확인해 주세요.</p>}
      <div className="warehouse-lines-heading"><div><h3>입고 상품 <span>{draft.lines.length}개</span></h3><p>적용단가는 최소 재고단위 기준입니다. 매입수량을 환산한 유상수량에만 금액을 계산하며 보너스는 금액에 더하지 않습니다.</p></div><button className="secondary-button" type="button" disabled={controlsLocked || !supplier || loading || Boolean(readError)} onClick={() => setPickerOpen(true)}>+ 상품 추가</button></div>
      <div className="warehouse-table-wrap warehouse-entry-table"><table><thead><tr><th>상품 · 규격</th><th>매입단위</th><th>매입수량</th><th>적용단가 / 최소단위</th><th>금액 · 환산수량</th><th>관리</th></tr></thead><tbody>{draft.lines.map((line, index) => { const view = views[index]; return <PurchaseEntryRow key={line.key} line={line} view={view} disabled={controlsLocked} onChange={patch => updateLine(line.key, patch)} onRemove={() => update({ lines: draft.lines.filter(item => item.key !== line.key) })} /> })}</tbody></table>{!draft.lines.length && <p className="warehouse-empty">+ 상품 추가에서 한 개 또는 여러 상품을 선택해 주세요.</p>}</div>
      {error && <p className="form-error" role="alert">{error}</p>}{draft.attempt && !busy && <p className="warehouse-notice">이전 저장 결과를 확인하지 못했습니다. 중복 생성을 막기 위해 같은 내용으로 다시 저장합니다.</p>}
      <footer className="warehouse-sticky-footer"><div><span>총 품목 <strong>{draft.lines.length}개</strong></span><span>총 매입금액 <strong>{views.some(view => view.error) ? '입력 확인 필요' : formatCurrency(previewTotal)}</strong></span><small>최종 수량·단가·금액은 저장 후 서버 결과로 확인합니다.</small></div><button className="primary-button" type="submit" disabled={busy || loading || Boolean(readError)}>{busy ? '저장 중…' : draft.attempt ? '같은 입고 초안 다시 저장' : '입고 초안 저장'}</button></footer>
    </form>}
    {detailId && <><QueryState loading={detailQuery.loading} error={detailQuery.error} correlationId={detailQuery.correlationId} onRetry={() => void detailQuery.reload()} />{selected && !detailQuery.loading && !detailQuery.error && <><div className="warehouse-detail-facts"><div><span>매입처</span><strong>{supplierName(selected.supplierId)}</strong></div><div><span>입고 창고</span><strong>{locations.find(item => item.id === selected.stockLocationId)?.name ?? '창고 정보 없음'}</strong></div><div><span>구매 담당자</span><strong>{userName(selected.purchaserUserId)}</strong></div><div><span>입고일</span><strong>{formatDate(selected.transactionDate)}</strong></div><div><span>상태</span>{selected.originalTransactionId ? <strong>입고 취소 기록 · 읽기 전용</strong> : <StatusBadge status={selected.status} />}</div><div><span>총 품목 / {selected.originalTransactionId ? '취소 금액' : '매입금액'}</span><strong>{selected.details.length}개 / {formatCurrency(selected.totalAmount)}</strong></div><div className="warehouse-note"><span>메모</span><strong>{selected.note || '없음'}</strong></div></div>{saveComparison?.id === selected.id && saveComparison.expected !== saveComparison.actual && <p role="alert" className="warehouse-notice">화면 예상금액 {formatCurrency(saveComparison.expected)}과 저장된 금액 {formatCurrency(saveComparison.actual)}이 다릅니다. 아래의 확정된 단가·수량을 다시 검토한 뒤 입고를 확정해 주세요.</p>}<>{selected.originalTransactionId && <div className="warehouse-notice"><p>원래 입고를 취소한 기록입니다. 아래 수량과 금액은 취소 대상을 나타내며 재고를 늘리는 새 입고가 아닙니다. 다시 확정하거나 취소할 수 없습니다.</p><button type="button" className="secondary-button" onClick={() => navigate(selected.originalTransactionId!)}>원래 입고 상세 보기</button></div>}<PurchaseDetailTable purchase={selected} products={products} /></>{selected.reversalReason && <p className="warehouse-notice">입고 취소 사유: {selected.reversalReason}<br />취소 처리: {userName(selected.reversedByUserId)} · {formatDateTime(selected.reversedAt ?? null)}</p>}{selected.postedAt && <p>{selected.originalTransactionId ? '취소 기록 처리' : '입고 확정'}: {userName(selected.postedByUserId)} · {formatDateTime(selected.postedAt)}</p>}{error && !action && <p className="form-error" role="alert">{error}</p>}<footer className="warehouse-sticky-footer"><strong>{selected.details.length}개 품목 · {formatCurrency(selected.totalAmount)}</strong>{!selected.originalTransactionId && selected.status === 'draft' && <button className="primary-button" disabled={busy} type="button" onClick={() => { setError(null); setAction('post') }}>재고 입고 확정</button>}{!selected.originalTransactionId && selected.status === 'posted' && <button className="danger-button" disabled={busy} type="button" onClick={() => { setError(null); setAction('reverse') }}>입고 취소</button>}{selected.originalTransactionId && <span>입고 취소 기록 · 읽기 전용</span>}{!selected.originalTransactionId && selected.status === 'reversed' && <span>취소된 입고 · 읽기 전용</span>}</footer></>}</>}
    {pickerOpen && <ProductPicker supplier={supplier} products={products} existing={draft.lines} onClose={() => setPickerOpen(false)} onAdd={newLines => { update({ lines: [...draft.lines, ...newLines] }); setPickerOpen(false) }} />}
    {supplierChange !== null && <WarehouseDialog title="매입처를 변경할까요?" onClose={() => setSupplierChange(null)}><p>추가한 상품과 적용단가를 모두 비웁니다. 취소하면 기존 입력을 유지합니다.</p><footer><button className="secondary-button" type="button" onClick={() => setSupplierChange(null)}>기존 입력 유지</button><button className="danger-button" type="button" onClick={() => { update({ supplierId: supplierChange, lines: [] }); setSupplierChange(null) }}>상품을 비우고 변경</button></footer></WarehouseDialog>}
    {action && selected && !selected.originalTransactionId && <WarehouseDialog title={action === 'post' ? '이 입고를 재고에 반영할까요?' : '이 입고를 취소할까요?'} busy={busy} onClose={() => { if (!pending.current) setAction(null) }}><p>{supplierName(selected.supplierId)} · {formatDate(selected.transactionDate)} · {selected.details.length}개 품목 · {formatCurrency(selected.totalAmount)}</p><p>{action === 'post' ? '전체 상품의 유상수량과 보너스수량을 중앙창고 재고에 반영합니다.' : '기존 입고의 취소 기록을 남기고 재고와 매입 내역을 되돌립니다.'}</p>{action === 'reverse' && <label>입고 취소 사유<textarea required disabled={busy} readOnly={Boolean(reversal.current)} maxLength={500} value={reverseReason} onChange={event => setReverseReason(event.target.value)} /></label>}{error && <p className="form-error" role="alert">{error}</p>}<footer><button className="secondary-button" type="button" disabled={busy} onClick={() => setAction(null)}>계속 확인</button><button className={action === 'post' ? 'primary-button' : 'danger-button'} type="button" disabled={busy || (action === 'reverse' && !reverseReason.trim())} onClick={() => void mutate()}>{busy ? '처리 중…' : action === 'post' ? '확인하고 재고 입고 확정' : '사유를 남기고 입고 취소'}</button></footer></WarehouseDialog>}
  </section>
}

function PurchaseEntryRow({ line, view, disabled, onChange, onRemove }: { line: WarehouseLine; view: ReturnType<typeof purchaseLineView>; disabled: boolean; onChange: (patch: Partial<WarehouseLine>) => void; onRemove: () => void }) {
  const label = `${view.product?.name ?? '상품 정보 없음'} ${view.variant?.displayName ?? ''}`
  return <><tr><td><strong>{view.product?.name ?? '상품 정보 없음'}</strong><small>{view.variant?.displayName} · {view.variant?.sku ?? view.product?.code ?? '코드 미등록'}</small></td><td><select aria-label={`${label} 매입단위`} disabled={disabled} value={line.purchaseUnit} onChange={event => onChange({ purchaseUnit: event.target.value })}><option value="base">{view.variant?.baseUnit ?? '최소단위'} · 1개</option>{purchaseUnits(view.variant).map(pack => <option key={pack.id} value={pack.id}>{pack.name} · {pack.conversionQuantity}{view.variant?.baseUnit}</option>)}</select></td><td><input aria-label={`${label} 매입수량`} inputMode="numeric" disabled={disabled} value={line.quantity} onChange={event => onChange({ quantity: event.target.value })} /></td><td>{view.price ? `${formatNumber(view.price.purchaseBaseUnitPrice)}원 / ${view.variant?.baseUnit ?? '최소단위'}` : '적용가격 없음'}<small>{view.pack && view.price ? `${view.pack.name}당 ${formatNumber(view.price.purchaseBaseUnitPrice * view.conversion)}원` : '최소 재고단위 기준'}</small></td><td><strong>{view.amount == null ? '확인 필요' : formatCurrency(view.amount)}</strong><small>유상 {formatNumber(Number.isFinite(view.baseQuantity) ? view.baseQuantity : 0)} · 보너스 {formatNumber(Number.isFinite(view.bonusQuantity) ? view.bonusQuantity : 0)} {view.variant?.baseUnit}</small></td><td><div className="warehouse-row-actions"><button type="button" className="secondary-button" disabled={disabled} aria-expanded={line.bonusOpen} onClick={() => onChange({ bonusOpen: !line.bonusOpen })}>보너스 {line.bonusOpen ? '접기' : '입력'}</button><button type="button" className="danger-button" disabled={disabled} aria-label={`${label} 삭제`} onClick={onRemove}>삭제</button></div></td></tr>{(view.error || line.bonusOpen) && <tr className="warehouse-row-extra"><td colSpan={6}>{view.error && <p role="alert" className="field-error">{view.error}</p>}{line.bonusOpen && <div className="warehouse-bonus"><label>보너스 단위<select aria-label={`${label} 보너스 단위`} disabled={disabled} value={line.bonusPackUnitId} onChange={event => onChange({ bonusPackUnitId: event.target.value, bonusPackCount: event.target.value ? line.bonusPackCount || '1' : '' })}><option value="">보너스 없음</option>{view.variant?.packUnits.filter(pack => pack.status === 'active').map(pack => <option key={pack.id} value={pack.id}>{pack.name} · {pack.conversionQuantity}{view.variant?.baseUnit}</option>)}</select></label><label>보너스 수량<input aria-label={`${label} 보너스 수량`} inputMode="numeric" disabled={disabled || !line.bonusPackUnitId} value={line.bonusPackCount} onChange={event => onChange({ bonusPackCount: event.target.value })} /></label><span>보너스는 매입금액에 가산되지 않습니다.</span></div>}</td></tr>}</>
}
function ProductPicker({ supplier, products, existing, onAdd, onClose }: { supplier?: Supplier; products: Product[]; existing: WarehouseLine[]; onAdd: (lines: WarehouseLine[]) => void; onClose: () => void }) {
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const candidates = useMemo(() => [...new Map((supplier?.productMappings ?? []).filter(mapping => mapping.status === 'active').flatMap(mapping => { const product = products.find(item => item.id === mapping.productId && item.status === 'active'); return (product?.variants ?? []).filter(variant => variant.status === 'active').map(variant => ({ mapping, product: product!, variant })) }).map(item => [item.variant.id, item])).values()], [products, supplier])
  const needle = search.toLocaleLowerCase('ko-KR')
  const visible = candidates.filter(item => [item.product.name, item.product.code, item.mapping.supplierProductCode, item.variant.displayName, item.variant.sku].some(value => value?.toLocaleLowerCase('ko-KR').includes(needle)))
  const add = () => onAdd(candidates.filter(item => selected.includes(item.variant.id) && !existing.some(line => line.variantId === item.variant.id)).map(item => ({ key: crypto.randomUUID(), mappingId: item.mapping.id, variantId: item.variant.id, purchaseUnit: purchaseUnits(item.variant).find(pack => pack.defaultPurchase)?.id ?? 'base', quantity: '1', bonusOpen: false, bonusPackUnitId: '', bonusPackCount: '' })))
  return <WarehouseDialog title="매입처 상품 추가" onClose={onClose}><p>여러 규격을 선택한 뒤 한 번에 추가할 수 있습니다. 이미 추가한 규격은 기존 행의 수량·단위를 수정해 주세요.</p><label>상품 검색<input type="search" placeholder="상품명 · 코드 · 규격" value={search} onChange={event => setSearch(event.target.value)} /></label><div className="warehouse-picker-results">{visible.map(item => { const duplicate = existing.some(line => line.variantId === item.variant.id); return <label key={item.variant.id}><input type="checkbox" checked={selected.includes(item.variant.id)} disabled={duplicate} onChange={event => setSelected(current => event.target.checked ? [...current, item.variant.id] : current.filter(id => id !== item.variant.id))} /><span><strong>{item.product.name} · {item.variant.displayName}</strong><small>{item.mapping.supplierProductCode ?? item.product.code ?? '코드 미등록'}{duplicate ? ' · 이미 추가됨 — 기존 행에서 수정' : ''}</small></span></label> })}{!visible.length && <p>검색 결과가 없습니다.</p>}</div><footer><span>{selected.length}개 선택</span><button type="button" className="secondary-button" onClick={onClose}>닫기</button><button type="button" className="primary-button" disabled={!selected.length} onClick={add}>선택한 상품 추가</button></footer></WarehouseDialog>
}
function PurchaseDetailTable({ purchase, products }: { purchase: Purchase; products: Product[] }) {
  return <div className="warehouse-table-wrap warehouse-detail-table"><table><thead><tr><th>상품 · 규격</th><th>매입단위 / 수량</th><th>적용단가 / 최소단위</th><th>{purchase.originalTransactionId ? '취소 금액' : '매입금액'}</th><th>보너스 단위 / 수량</th><th>{purchase.originalTransactionId ? '취소 환산수량' : '입고 환산수량'}</th></tr></thead><tbody>{purchase.details.map(line => { const product = products.find(item => item.variants.some(variant => variant.id === line.productVariantId)); const variant = product?.variants.find(item => item.id === line.productVariantId); const pack = variant?.packUnits.find(item => item.id === line.packUnitId); const bonus = variant?.packUnits.find(item => item.id === line.bonusPackUnitId); return <tr key={line.id}><td><strong>{product?.name ?? '상품 정보 없음'}</strong><small>{variant?.displayName ?? '규격 정보 없음'}</small></td><td>{line.packUnitId ? pack?.name ?? '포장단위 정보 없음' : variant?.baseUnit ?? '최소단위'} · {formatNumber(line.packCount ?? line.purchasedBaseQuantity)}<small>단위당 {formatNumber(line.conversionQuantitySnapshot)}{variant?.baseUnit}</small></td><td>{formatNumber(line.purchaseBaseUnitPriceSnapshot)}원 / {variant?.baseUnit ?? '최소단위'}</td><td><strong>{formatCurrency(line.purchaseAmount)}</strong></td><td>{line.bonusPackUnitId ? `${bonus?.name ?? '포장단위 정보 없음'} · ${formatNumber(line.bonusPackCount ?? 0)}` : '없음'}<small>{formatNumber(line.bonusBaseQuantity)}{variant?.baseUnit}</small></td><td><strong>{formatNumber(line.totalReceivedBaseQuantity)}{variant?.baseUnit}</strong><small>유상 {formatNumber(line.purchasedBaseQuantity)} + 보너스 {formatNumber(line.bonusBaseQuantity)}</small></td></tr> })}</tbody><tfoot><tr><th colSpan={3}>전체 {purchase.details.length}개 품목</th><td colSpan={3}><strong>{formatCurrency(purchase.totalAmount)}</strong></td></tr></tfoot></table></div>
}
function WarehouseDialog({ title, busy = false, onClose, children }: { title: string; busy?: boolean; onClose: () => void; children: React.ReactNode }) {
  const focus = useDialogFocus<HTMLElement>({ onDismiss: onClose, busy })
  return <div className="modal-backdrop"><section {...focus} role="dialog" aria-modal="true" aria-label={title} aria-busy={busy} tabIndex={-1} className="audit-dialog warehouse-dialog"><h2>{title}</h2>{children}</section></div>
}
function errorMessage(caught: unknown, fallback: string) { return caught instanceof ApiError ? `${caught.message}${caught.correlationId ? ` · 문의 코드: ${caught.correlationId}` : ''}` : fallback }
