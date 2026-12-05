import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { api, ApiError } from '../api/client'
import type { InventoryAdjustmentRequest, InventoryMovementResponse } from '../api/generated'
import type { Product, StockBalance, StockLocation } from '../api/types'
import { useApiPagedQuery } from '../api/useApiPagedQuery'
import { useAuth } from '../auth/authContextState'
import { QueryState } from '../shared/QueryState'
import { formatDateTime, formatNumber } from '../shared/format'
import { useDialogFocus } from '../shared/useDialogFocus'
import './inventoryLifecycle.css'

type ReviewedAdjustment = { body: InventoryAdjustmentRequest; locationName: string; productName: string; unit: string }

/** Admin adjustment is a signed delta; it never calls the capability-scoped batch-count API. */
export function InventoryAdjustmentWorkspace({ initialLocationId = '', initialVariantId = '' }: { initialLocationId?: string; initialVariantId?: string } = {}) {
  const { requestContext, session } = useAuth()
  const locationsQuery = useApiPagedQuery<StockLocation>('/api/v1/stock-locations?size=100')
  const productsQuery = useApiPagedQuery<Product>('/api/v1/products?size=100')
  // Preserve labels and entered values while the same user's credentials refresh.
  const cache = useRef<{ locations: StockLocation[]; products: Product[] }>({ locations: [], products: [] })
  if (locationsQuery.data) cache.current.locations = locationsQuery.data
  if (productsQuery.data) cache.current.products = productsQuery.data
  const locations = cache.current.locations.filter(item => item.status === 'active')
  const variants = cache.current.products.flatMap(product => product.variants.map(variant => ({
    ...variant, productName: product.name,
    label: variant.displayName.includes(product.name) ? variant.displayName : `${product.name} · ${variant.displayName}`,
  })))
  const [locationId, setLocationId] = useState(initialLocationId)
  const [variantId, setVariantId] = useState(initialVariantId)
  const [quantity, setQuantity] = useState('')
  const [cost, setCost] = useState('')
  const costTouched = useRef(false)
  const [reason, setReason] = useState('')
  const [reviewed, setReviewed] = useState<ReviewedAdjustment | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [correlationId, setCorrelationId] = useState<string | null>(null)
  const [receipt, setReceipt] = useState<InventoryMovementResponse | null>(null)
  const retry = useRef({ fingerprint: '', key: '' })
  const pending = useRef(false)
  const active = useRef(false)
  useEffect(() => { active.current = true; return () => { active.current = false } }, [])
  const scope = useMemo(() => ({ locationId, variantId, tenant: requestContext?.tenantSubdomain, userId: session?.user.id }), [locationId, variantId, requestContext?.tenantSubdomain, session?.user.id])
  const currentScope = useRef(scope)
  currentScope.current = scope
  const balances = useApiPagedQuery<StockBalance>(locationId ? `/api/v1/inventory/balances?locationId=${encodeURIComponent(locationId)}` : null)
  const latestBalanceReload = useRef(balances.reload)
  latestBalanceReload.current = balances.reload
  const selectedBalance = balances.data?.find(item => item.productVariantId === variantId)
  const selectedLocation = locations.find(item => item.id === locationId)
  const selectedVariant = variants.find(item => item.id === variantId)
  const loading = locationsQuery.loading || productsQuery.loading || balances.loading
  const readError = locationsQuery.error || productsQuery.error || balances.error

  useEffect(() => {
    if (!costTouched.current && !balances.loading && !balances.error) {
      setCost(selectedBalance?.averageUnitCost == null ? '' : String(selectedBalance.averageUnitCost))
    }
  }, [selectedBalance?.averageUnitCost, balances.loading, balances.error, locationId, variantId])

  const changeTarget = (field: 'location' | 'variant', value: string) => {
    if (pending.current) return
    if (field === 'location') setLocationId(value)
    else setVariantId(value)
    costTouched.current = false
    setCost(''); setQuantity(''); setReason(''); setReceipt(null); setReviewed(null); setError(null); setCorrelationId(null)
    retry.current = { fingerprint: '', key: '' }
  }

  const review = (event: FormEvent) => {
    event.preventDefault()
    if (pending.current || loading || readError || !requestContext) return
    setError(null); setReceipt(null); setCorrelationId(null)
    if (!selectedLocation || !selectedVariant) return setError('재고 위치와 상품을 선택해 주세요.')
    const delta = Number(quantity)
    if (!/^-?\d+$/.test(quantity) || !Number.isSafeInteger(delta) || delta === 0 || delta < -2147483648 || delta > 2147483647) {
      return setError('추가하거나 차감할 수량을 0이 아닌 정수로 입력해 주세요.')
    }
    if (!/^\d+(\.\d{1,4})?$/.test(cost) || !Number.isFinite(Number(cost)) || Number(cost) >= 100_000_000_000_000) {
      return setError('원가를 0 이상, 소수점 넷째 자리 이내로 직접 입력해 주세요.')
    }
    if (!reason.trim()) return setError('수량을 조정하는 사유를 입력해 주세요.')
    const command = { stockLocationId: locationId, productVariantId: variantId, signedQuantity: delta, unitCost: Number(cost), reason: reason.trim() }
    const fingerprint = JSON.stringify([requestContext.tenantSubdomain, session?.user.id, command])
    if (retry.current.fingerprint !== fingerprint) retry.current = { fingerprint, key: crypto.randomUUID() }
    setReviewed({ body: { ...command, idempotencyKey: retry.current.key }, locationName: selectedLocation.name, productName: selectedVariant.label, unit: selectedVariant.baseUnit })
  }

  const submit = async () => {
    if (!reviewed || !requestContext || pending.current) return
    const startedScope = scope
    const isCurrent = () => active.current && currentScope.current === startedScope
    pending.current = true; setBusy(true); setError(null); setCorrelationId(null)
    try {
      const response = await api.post<InventoryMovementResponse, InventoryAdjustmentRequest>('/api/v1/inventory/adjustments', requestContext, reviewed.body)
      if (!isCurrent()) return
      setReceipt(response.data); setCorrelationId(response.correlationId); setReviewed(null)
      setQuantity(''); setReason(''); retry.current = { fingerprint: '', key: '' }
      // A later read failure cannot undo the acknowledged adjustment or offer it for reposting.
      void latestBalanceReload.current()
    } catch (caught) {
      if (!isCurrent()) return
      setError(caught instanceof ApiError ? caught.message : '반영 결과를 확인하지 못했습니다. 같은 내용으로 다시 시도해 주세요.')
      setCorrelationId(caught instanceof ApiError ? caught.correlationId ?? null : null)
    } finally {
      pending.current = false
      if (isCurrent()) setBusy(false)
    }
  }

  return <section className="panel inventory-adjustment-workspace">
    <div className="panel-heading"><div><p className="eyebrow">관리자 수량 조정</p><h2>한 상품의 수량 조정</h2><p>현재 수량에 더하거나 뺄 수량을 입력합니다. 최종 재고 수량을 입력하는 방식이 아닙니다.</p></div></div>
    <QueryState loading={loading} error={readError} correlationId={locationsQuery.correlationId || productsQuery.correlationId || balances.correlationId} onRetry={() => void Promise.all([locationsQuery.reload(), productsQuery.reload(), balances.reload()])} />
    {receipt && <div role="status" className="inventory-adjustment-receipt"><strong>재고 수량을 조정했습니다.</strong><span>{receipt.productVariantName ?? selectedVariant?.label} · {(receipt.signedQuantity ?? 0) > 0 ? '+' : ''}{formatNumber(receipt.signedQuantity ?? 0)} · {formatDateTime(receipt.occurredAt ?? null)}</span>{correlationId && <small>문의 코드 {correlationId}</small>}</div>}
    <form onSubmit={review} noValidate>
      <fieldset disabled={busy || loading || Boolean(readError)} className="inventory-adjustment-controls">
        <div className="inventory-adjustment-grid">
          <label>재고 위치<select value={locationId} onChange={event => changeTarget('location', event.target.value)}><option value="">위치 선택</option>{locations.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label>상품<select value={variantId} onChange={event => changeTarget('variant', event.target.value)}><option value="">상품 선택</option>{variants.map(item => <option key={item.id} value={item.id}>{item.label}{item.sku ? ` · ${item.sku}` : ''}{item.status === 'inactive' ? ' · 비활성' : ''}</option>)}</select></label>
        </div>
        {selectedVariant && <p className="inventory-adjustment-baseline">현재 조회 수량: {selectedBalance ? `${formatNumber(selectedBalance.quantity)} ${selectedVariant.baseUnit}` : loading ? '조회 중…' : readError ? '조회할 수 없음' : '잔고 기록 없음'}. 실제 반영 시점의 수량에 증감을 적용합니다.</p>}
        <div className="inventory-adjustment-grid">
          <label>조정 수량<input type="text" inputMode="text" aria-describedby="inventory-adjustment-quantity-help" value={quantity} onChange={event => setQuantity(event.target.value)} placeholder="예: 3 또는 -2" /><small id="inventory-adjustment-quantity-help">추가할 때 양수, 차감할 때 음수 · {selectedVariant?.baseUnit ?? '최소 단위'} 기준</small></label>
          <label>원가<input type="text" inputMode="decimal" value={cost} onChange={event => { costTouched.current = true; setCost(event.target.value) }} placeholder="직접 입력" /><small>알 수 없는 원가는 빈칸으로 표시합니다. 실제 0원인 경우에만 0을 입력합니다.</small></label>
        </div>
        <label>조정 사유<textarea maxLength={500} rows={3} value={reason} onChange={event => setReason(event.target.value)} placeholder="수량 차이가 발생한 이유를 입력해 주세요." /></label>
        {!reviewed && error && <div role="alert" className="form-error">{error}</div>}
        <div className="inventory-adjustment-actions"><button type="submit" className="primary-button">조정 내용 확인</button></div>
      </fieldset>
    </form>
    {reviewed && <AdjustmentDialog reviewed={reviewed} busy={busy} error={error} correlationId={correlationId} onClose={() => { if (!pending.current) { setReviewed(null); setError(null) } }} onConfirm={() => void submit()} />}
  </section>
}

function AdjustmentDialog({ reviewed, busy, error, correlationId, onClose, onConfirm }: {
  reviewed: ReviewedAdjustment; busy: boolean; error: string | null; correlationId: string | null; onClose: () => void; onConfirm: () => void
}) {
  const focus = useDialogFocus<HTMLDivElement>({ onDismiss: onClose, busy })
  useEffect(() => {
    if (error) focus.ref.current?.querySelector<HTMLElement>('[role="alert"]')?.focus()
    else if (busy) focus.ref.current?.focus()
  }, [busy, error, focus.ref])
  const delta = reviewed.body.signedQuantity ?? 0
  return <div className="inventory-adjustment-backdrop"><div {...focus} tabIndex={-1} role="dialog" aria-modal="true" aria-busy={busy} aria-labelledby="inventory-adjustment-title" className="inventory-adjustment-dialog" onKeyDown={event => { if (busy && event.key === 'Tab') event.preventDefault(); else focus.onKeyDown(event) }}>
    <h2 id="inventory-adjustment-title">이 수량을 조정할까요?</h2>
    <dl><div><dt>위치</dt><dd>{reviewed.locationName}</dd></div><div><dt>상품</dt><dd>{reviewed.productName}</dd></div><div><dt>수량 변경</dt><dd>{delta > 0 ? '추가' : '차감'} {formatNumber(Math.abs(delta))} {reviewed.unit}</dd></div><div><dt>원가</dt><dd>{new Intl.NumberFormat('ko-KR', { maximumFractionDigits: 4 }).format(reviewed.body.unitCost ?? 0)}원</dd></div><div><dt>사유</dt><dd>{reviewed.body.reason}</dd></div></dl>
    {reviewed.body.unitCost === 0 && <p className="inventory-adjustment-zero">원가를 실제 0원으로 확인한 경우에만 반영해 주세요.</p>}
    <p>현재 재고에 위 수량만큼 더하거나 뺍니다. 조정 사유와 실행 내역이 기록됩니다.</p>
    {error && <div role="alert" tabIndex={-1} className="form-error">{error}{correlationId && <small>문의 코드 {correlationId}</small>}</div>}
    <div className="inventory-adjustment-actions"><button type="button" disabled={busy} onClick={onClose}>다시 확인</button><button type="button" className="primary-button" disabled={busy} onClick={onConfirm}>{busy ? '반영 중…' : '확인하고 수량 조정'}</button></div>
  </div></div>
}
