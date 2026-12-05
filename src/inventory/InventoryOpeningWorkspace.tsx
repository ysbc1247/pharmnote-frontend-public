import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../api/client'
import type { InventoryCountBatchResponse, InventoryCountRequest } from '../api/generated'
import type { StockLocation, UserSummary, Supplier } from '../api/types'
import { useApiPagedQuery } from '../api/useApiPagedQuery'
import { useApiQuery } from '../api/useApiQuery'
import { useAuth } from '../auth/authContextState'
import { QueryState } from '../shared/QueryState'
import { formatDateTime, formatNumber } from '../shared/format'
import { ListPagination } from '../shared/ListPagination'
import { useDialogFocus } from '../shared/useDialogFocus'
import { postInventoryCount, type OpeningInventoryProduct } from './inventoryCountApi'
import { decimalUnits, formatDecimalInput, formatDecimalUnits, validOpeningQuantity } from './inventoryDecimal'
import './inventoryOpening.css'

type Draft = { quantity: string; cost: string }
type Review = { body: InventoryCountRequest; products: OpeningInventoryProduct[]; exactCosts: string[]; totalQuantity: bigint; totalAmount: bigint }
export function InventoryOpeningWorkspace() {
  const { requestContext, hasRole } = useAuth()
  const locationsQuery = useApiPagedQuery<StockLocation>(hasRole('admin') ? '/api/inventory/count-locations' : null)
  const usersQuery = useApiPagedQuery<UserSummary>(hasRole('admin') ? '/api/v1/users?size=100' : null)
  const [locationId, setLocationId] = useState('')
  const [search, setSearch] = useState('')
  const [supplierId, setSupplierId] = useState('')
  const [category, setCategory] = useState('')
  const [inputState, setInputState] = useState('')
  const suppliersQuery = useApiPagedQuery<Supplier>(hasRole('admin') ? '/api/v1/suppliers?size=100' : null)
  const productCache = useRef<Record<string, OpeningInventoryProduct>>({})
  const baselineCategories = useRef<string[]>([])
  const [onlyEligible, setOnlyEligible] = useState(true)
  const [page, setPage] = useState(1)
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [note, setNote] = useState('')
  const [review, setReview] = useState<Review | null>(null)
  const [zeroConfirmed, setZeroConfirmed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [receipt, setReceipt] = useState<InventoryCountBatchResponse | null>(null)
  const [batchId, setBatchId] = useState<string | null>(null)
  const pending = useRef(false)
  const active = useRef(true)
  useEffect(() => { active.current = true; return () => { active.current = false } }, [])
  const productsQuery = useApiPagedQuery<OpeningInventoryProduct>(locationId ? `/api/inventory/locations/${encodeURIComponent(locationId)}/count-products?mode=opening${supplierId ? `&supplierId=${encodeURIComponent(supplierId)}` : ''}` : null)
  const historyQuery = useApiPagedQuery<InventoryCountBatchResponse>(locationId ? `/api/inventory/count-history?locationType=central_warehouse&stockLocationId=${encodeURIComponent(locationId)}&size=100` : null)
  const batchQuery = useApiQuery<InventoryCountBatchResponse>(batchId ? `/api/inventory/count-history/${encodeURIComponent(batchId)}` : null)
  const locations = (locationsQuery.data ?? []).filter(item => item.locationType === 'central_warehouse' && item.status === 'active')
  const products = productsQuery.data ?? []
  for (const item of products) if (item.productVariantId) productCache.current[item.productVariantId] = item
  if (!supplierId && productsQuery.data) baselineCategories.current = [...new Set(products.map(item => item.productCategory).filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b, 'ko'))
  const categories = [...new Set([...baselineCategories.current, ...products.map(item => item.productCategory).filter((value): value is string => Boolean(value))])].sort((a, b) => a.localeCompare(b, 'ko'))
  useEffect(() => {
    const central = (locationsQuery.data ?? []).filter(item => item.locationType === 'central_warehouse' && item.status === 'active')
    if (!locationId && central.length === 1) setLocationId(central[0].id)
  }, [locationId, locationsQuery.data])
  const needle = search.trim().toLocaleLowerCase('ko-KR')
  const visible = products.filter(item => (!category || item.productCategory === category) && (!inputState || (inputState === 'entered' ? Boolean(drafts[item.productVariantId ?? '']?.quantity !== undefined && drafts[item.productVariantId ?? '']?.quantity !== '') : !drafts[item.productVariantId ?? '']?.quantity)) && (!onlyEligible || item.openingEligible === true) && (!needle || [item.productName, item.productVariantName, item.productVariantSku].some(value => value?.toLocaleLowerCase('ko-KR').includes(needle))))
  const selected = Object.entries(drafts).filter(([, draft]) => draft.quantity !== '').map(([id]) => productCache.current[id]).filter((item): item is OpeningInventoryProduct => Boolean(item))
  const hiddenCount = selected.filter(item => !visible.slice((Math.min(page, Math.max(1, Math.ceil(visible.length / 25))) - 1) * 25, Math.min(page, Math.max(1, Math.ceil(visible.length / 25))) * 25).some(row => row.productVariantId === item.productVariantId)).length
  const enteredVisible = visible.filter(item => drafts[item.productVariantId ?? '']?.quantity !== undefined && drafts[item.productVariantId ?? '']?.quantity !== '').length
  const invalid = selected.some(item => !validOpeningQuantity(drafts[item.productVariantId!].quantity) || decimalUnits(drafts[item.productVariantId!].cost) == null || item.openingEligible !== true)
  const totalQuantity = selected.reduce((sum, item) => sum + (validOpeningQuantity(drafts[item.productVariantId!].quantity) ? BigInt(drafts[item.productVariantId!].quantity) : 0n), 0n)
  const totalAmount = selected.reduce((sum, item) => sum + (validOpeningQuantity(drafts[item.productVariantId!].quantity) ? BigInt(drafts[item.productVariantId!].quantity) * (decimalUnits(drafts[item.productVariantId!].cost) ?? 0n) : 0n), 0n)
  const resetFilters = () => { setSupplierId(''); setCategory(''); setSearch(''); setOnlyEligible(true); setInputState(''); setPage(1) }
  const nextQuantity = (id: string) => {
    const inputs = Array.from(document.querySelectorAll<HTMLInputElement>('.opening-table-wrap input[data-opening-quantity]'))
    inputs[inputs.findIndex(input => input.dataset.openingQuantity === id) + 1]?.focus()
  }
  const currentPage = Math.min(page, Math.max(1, Math.ceil(visible.length / 25)))
  const readError = locationsQuery.error ?? productsQuery.error
  const loading = locationsQuery.loading || productsQuery.loading
  const history = batchQuery.data ?? receipt
  const actor = (id?: string) => usersQuery.data?.find(item => item.id === id)?.displayName ?? '처리자 정보 없음'
  const changeDraft = (item: OpeningInventoryProduct, patch: Partial<Draft>) => {
    if (pending.current || !item.productVariantId) return
    setDrafts(current => ({ ...current, [item.productVariantId!]: { ...(current[item.productVariantId!] ?? { quantity: '', cost: item.suggestedOpeningUnitCost == null ? '' : String(item.suggestedOpeningUnitCost) }), ...patch } }))
    setError(null)
  }
  const prepare = () => {
    setError(null)
    if (!locationId || loading || readError) return
    if (!selected.length || selected.length > 100) return setError('초기수량을 입력한 품목을 1개 이상, 100개 이하로 선택해 주세요.')
    for (const item of selected) {
      const draft = drafts[item.productVariantId!]
      if (item.openingEligible !== true) return setError(`${item.productName}: 기존 재고 또는 거래가 있어 초기재고를 등록할 수 없습니다.`)
      if (!/^\d+$/.test(draft.quantity) || Number(draft.quantity) > 2147483647) return setError(`${item.productName}: 초기수량은 0 이상의 정수로 입력해 주세요.`)
      if (decimalUnits(draft.cost) == null) return setError(`${item.productName}: 단위원가를 0 이상, 소수점 넷째 자리 이내로 입력해 주세요.`)
    }
    setZeroConfirmed(false)
    setReview({ products: selected, exactCosts: selected.map(item => drafts[item.productVariantId!].cost), totalQuantity, totalAmount, body: { operationType: 'opening_stock', idempotencyKey: crypto.randomUUID(), note: note.trim() || null, confirmedLines: selected.map(item => ({ productVariantId: item.productVariantId, countedQuantity: Number(drafts[item.productVariantId!].quantity), stockVersion: item.stockVersion, unitCostSnapshot: Number(drafts[item.productVariantId!].cost) })) } })
  }
  const submit = async () => {
    if (!requestContext || !review || pending.current || (review.body.confirmedLines?.some(item => item.unitCostSnapshot === 0) && !zeroConfirmed)) return
    pending.current = true; setBusy(true); setError(null)
    try {
      const response = await postInventoryCount(requestContext, locationId, review.body, review.exactCosts)
      if (!active.current) return
      setReceipt(response.data); setBatchId(response.data.batchId ?? null); setReview(null); setDrafts({}); setNote('')
      void productsQuery.reload(); void historyQuery.reload()
    } catch (caught) {
      if (!active.current) return
      setError(caught instanceof ApiError ? `${caught.message}${caught.correlationId ? ` · 문의 코드: ${caught.correlationId}` : ''}` : '저장 결과를 확인하지 못했습니다. 같은 내용으로 다시 시도해 주세요.')
      if (caught instanceof ApiError && caught.status === 409 && !caught.code.toLowerCase().includes('idempot')) {
        setReview(null)
        await productsQuery.reload()
        setError('입력 중 재고가 변경되었습니다. 최신 수량과 등록 가능 여부를 확인한 뒤 다시 검토해 주세요.')
      }
    } finally { pending.current = false; if (active.current) setBusy(false) }
  }
  if (!hasRole('admin')) return <p role="alert">관리자만 중앙창고 초기재고를 등록할 수 있습니다.</p>
  return <section className="opening-workspace">
    <header><h2>중앙창고 초기재고</h2><p>거래를 시작하기 전 실제 수량과 단위원가를 함께 등록합니다. 이미 재고·실사·입출고 이력이 있는 상품은 등록할 수 없습니다.</p><p>기존 재고 조정과 달리 최종 초기수량을 입력합니다. 매입처 채무나 담당자 미수금은 생성하지 않습니다.</p></header>
    <QueryState loading={loading} error={readError} correlationId={locationsQuery.correlationId ?? productsQuery.correlationId} onRetry={() => void Promise.all([locationsQuery.reload(), productsQuery.reload()])} />
    <div className="opening-toolbar">
      <label>중앙창고<select disabled={busy} value={locationId} onChange={event => { if (selected.length && !window.confirm('창고를 변경하면 입력한 수량과 원가가 지워집니다. 변경할까요?')) return; productCache.current = {}; baselineCategories.current = []; setLocationId(event.target.value); setDrafts({}); setReceipt(null); setBatchId(null); setPage(1) }}><option value="">중앙창고 선택</option>{locations.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>매입처<select value={supplierId} disabled={busy || suppliersQuery.loading || Boolean(suppliersQuery.error)} onChange={event => { setSupplierId(event.target.value); setPage(1) }}><option value="">전체</option>{(suppliersQuery.data ?? []).filter(item => item.status === 'active').map(item => <option key={item.id} value={item.id} disabled={item.warehouseReceiptEnabled !== true}>{item.name}{item.warehouseReceiptEnabled !== true ? ' · 중앙입고 대상 아님' : ''}</option>)}</select></label>
      <label>제품 카테고리<select value={category} disabled={busy} onChange={event => { setCategory(event.target.value); setPage(1) }}><option value="">전체</option>{categories.map(name => <option key={name} value={name}>{name}</option>)}</select></label>
      <label>상품 검색<input type="search" value={search} onChange={event => { setSearch(event.target.value); setPage(1) }} placeholder="제품명 · 규격 · 코드" /></label>
      <label className="checkbox-field"><input type="checkbox" checked={onlyEligible} onChange={event => { setOnlyEligible(event.target.checked); setPage(1) }} />초기등록 가능 상품만</label>
      <button type="button" className="secondary-button" disabled={busy} onClick={resetFilters}>필터 초기화</button>
      <label>입력 상태<select value={inputState} onChange={event => { setInputState(event.target.value); setPage(1) }}><option value="">전체</option><option value="entered">입력 완료</option><option value="empty">미입력</option></select></label>
    </div>
    <QueryState loading={suppliersQuery.loading} error={suppliersQuery.error} onRetry={() => void suppliersQuery.reload()} />
    {locationId && <p className="opening-summary" role="status">조회 {visible.length}개 품목 · 입력 {enteredVisible}개 · 미입력 {visible.length - enteredVisible}개 · 전체 초안 {selected.length}개 · 초기재고 금액 {invalid ? '입력 확인 필요' : `${formatDecimalUnits(totalAmount)}원`}{hiddenCount > 0 && <span> · 필터/페이지 밖 입력 {hiddenCount}개도 저장 대상입니다. <button type="button" onClick={resetFilters}>입력 품목 확인</button></span>}</p>}

    {locationId && !loading && !readError && <><div className="opening-table-wrap"><table><thead><tr><th>제품 · 규격 / 코드</th><th>현재 수량</th><th>등록 상태</th><th>실제 초기수량</th><th>단위원가 · 원</th><th>재고금액 · 원</th></tr></thead><tbody>{visible.slice((currentPage - 1) * 25, currentPage * 25).map(item => {
      const draft = drafts[item.productVariantId ?? ''] ?? { quantity: '', cost: item.suggestedOpeningUnitCost == null ? '' : String(item.suggestedOpeningUnitCost) }
      return <tr key={item.productVariantId}><td><strong>{item.productName}</strong><small>{item.productVariantName} · {item.productVariantSku ?? 'SKU 미등록'}</small></td><td>{formatNumber(item.systemQuantity ?? 0)}개</td><td>{item.openingEligible ? draft.quantity !== '' ? '입력 완료' : '미등록' : item.openingBlockedReason === 'already_confirmed' || item.initialCountConfirmed ? '초기재고 등록 완료' : '기존 재고/실사/입출고 이력 있음'}</td><td><input aria-label={`${item.productName} ${item.productVariantName} 초기수량`} disabled={busy || item.openingEligible !== true} data-opening-quantity={item.productVariantId} inputMode="numeric" value={draft.quantity} aria-invalid={draft.quantity !== '' && !validOpeningQuantity(draft.quantity)} placeholder="미입력" onChange={event => { if (/^\d*$/.test(event.target.value)) changeDraft(item, { quantity: event.target.value }) }} /></td><td><input aria-label={`${item.productName} ${item.productVariantName} 단위원가`} disabled={busy || item.openingEligible !== true} inputMode="decimal" value={formatDecimalInput(draft.cost)} aria-invalid={draft.quantity !== '' && decimalUnits(draft.cost) == null} onKeyDown={event => { if (event.key === 'Enter') { event.preventDefault(); nextQuantity(item.productVariantId!) } }} placeholder="원가 직접 입력" onChange={event => { const value = event.target.value.replaceAll(',', ''); if (/^\d*(\.\d*)?$/.test(value)) changeDraft(item, { cost: value }) }} /><small>{item.openingCostSource === 'STOCK_AVERAGE' ? '기존 평균원가' : item.openingCostSource === 'SUPPLIER_PRICE' ? '유효 매입처 단가' : '추천 없음 · 직접 입력'}{item.suggestedOpeningUnitCost != null && ` · ${formatDecimalInput(String(item.suggestedOpeningUnitCost))}원`}</small></td><td className="numeric">{draft.quantity === '' ? '—' : validOpeningQuantity(draft.quantity) && decimalUnits(draft.cost) != null ? `${formatDecimalUnits(BigInt(draft.quantity) * decimalUnits(draft.cost)!)}원` : '입력 확인 필요'}{draft.quantity !== '' && (!validOpeningQuantity(draft.quantity) || decimalUnits(draft.cost) == null) && <small role="alert">수량은 0 이상의 정수, 원가는 소수 4자리까지 입력해 주세요.</small>}</td></tr>
    })}</tbody></table>{!visible.length && <p className="opening-empty">조건에 맞는 상품이 없습니다. 검색어와 등록 가능 필터를 확인해 주세요.</p>}</div><ListPagination count={visible.length} page={currentPage} pageSize={25} onChange={setPage} label="초기재고 상품 페이지" /><label>메모<textarea disabled={busy} maxLength={500} value={note} onChange={event => setNote(event.target.value)} /></label><footer className="opening-review-bar"><span>입력한 품목 <strong>{selected.length} / 100개</strong> · 총 수량 {totalQuantity.toLocaleString('ko-KR')}개 · 총액 {invalid ? '입력 확인 필요' : `${formatDecimalUnits(totalAmount)}원`} · 빈 수량은 저장하지 않습니다.</span><button type="button" className="secondary-button" disabled={busy || selected.length === 0} onClick={() => { if (window.confirm('입력한 초기재고 초안을 지울까요?')) { setDrafts({}); setNote(''); setError(null) } }}>취소</button><button className="primary-button" disabled={busy || selected.length === 0 || selected.length > 100 || invalid} onClick={prepare} type="button">입력한 초기재고 확인</button></footer></>}
    {error && !review && <p className="form-error" role="alert">{error}</p>}
    {receipt && <p className="success-banner" role="status">초기재고 {receipt.confirmedLineCount}개 품목을 저장했습니다. 현재 재고와 입출고 내역에서 확인할 수 있습니다.</p>}
    {locationId && <section className="opening-history"><h3>저장 이력</h3><QueryState loading={historyQuery.loading || batchQuery.loading} error={historyQuery.error ?? batchQuery.error} onRetry={() => void Promise.all([historyQuery.reload(), batchQuery.reload()])} /><div className="opening-history-list">{(historyQuery.data ?? []).filter(item => item.operationType === 'opening_stock').map(item => <button type="button" key={item.batchId} onClick={() => setBatchId(item.batchId ?? null)}>{formatDateTime(item.postedAt ?? null)} · {item.confirmedLineCount}품목 · {actor(item.actorUserId)}</button>)}</div>{!historyQuery.loading && !historyQuery.error && !(historyQuery.data ?? []).some(item => item.operationType === 'opening_stock') && <p>저장된 초기재고 이력이 없습니다.</p>}{history && !batchQuery.loading && !batchQuery.error && <div className="opening-table-wrap"><h4>{history.stockLocationName} · {formatDateTime(history.postedAt ?? null)} · {actor(history.actorUserId)}</h4><p>메모: {history.note ?? '없음'}</p><table><thead><tr><th>제품 · 규격</th><th>등록 수량</th><th>단위원가</th></tr></thead><tbody>{history.lines?.map(item => <tr key={item.productVariantId}><td>{item.productName} · {item.productVariantName}</td><td>{formatNumber(item.countedQuantity ?? 0)}개</td><td>{item.unitCostSnapshot == null ? '기록 없음' : `${formatDecimalInput(String(item.unitCostSnapshot))}원`}</td></tr>)}</tbody></table></div>}</section>}
    {review && <OpeningReview review={review} busy={busy} error={error} zeroConfirmed={zeroConfirmed} onZeroChange={setZeroConfirmed} onClose={() => { if (!pending.current) setReview(null) }} onSubmit={() => void submit()} />}
  </section>
}
function OpeningReview({ review, busy, error, zeroConfirmed, onZeroChange, onClose, onSubmit }: { review: Review; busy: boolean; error: string | null; zeroConfirmed: boolean; onZeroChange: (value: boolean) => void; onClose: () => void; onSubmit: () => void }) {
  const focus = useDialogFocus<HTMLElement>({ onDismiss: onClose, busy })
  const zero = review.body.confirmedLines?.some(item => item.unitCostSnapshot === 0)
  return <div className="modal-backdrop"><section {...focus} role="dialog" aria-modal="true" aria-labelledby="opening-review-title" aria-busy={busy} tabIndex={-1} className="audit-dialog opening-review"><h2 id="opening-review-title">초기재고 {review.products.length}개 품목을 등록할까요?</h2><p>아래에 입력한 품목만 저장됩니다. 저장 후 이 화면에서 수정할 수 없습니다.</p><p>총 수량 {review.totalQuantity.toLocaleString('ko-KR')}개 · 총 초기재고 금액 {formatDecimalUnits(review.totalAmount)}원</p><div className="opening-table-wrap"><table><thead><tr><th>제품</th><th>수량</th><th>단위원가</th></tr></thead><tbody>{review.body.confirmedLines?.map((line, index) => <tr key={line.productVariantId}><td>{review.products[index].productName} · {review.products[index].productVariantName}</td><td>{formatNumber(line.countedQuantity ?? 0)}개</td><td>{formatDecimalInput(review.exactCosts[index])}원</td></tr>)}</tbody></table></div>{zero && <label className="checkbox-field"><input type="checkbox" checked={zeroConfirmed} disabled={busy} onChange={event => onZeroChange(event.target.checked)} />표시된 0원 원가가 실제 원가임을 확인했습니다.</label>}{error && <p role="alert" className="form-error">{error}</p>}<footer><button type="button" disabled={busy} className="secondary-button" onClick={onClose}>다시 확인</button><button type="button" disabled={busy || Boolean(zero && !zeroConfirmed)} className="primary-button" onClick={onSubmit}>{busy ? '저장 중…' : '초기재고 저장'}</button></footer></section></div>
}
