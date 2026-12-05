import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { api } from '../../api/client'
import type { DisposeReturnRequest } from '../../api/generated'
import type { Product, ReturnInspection, StockLocation } from '../../api/types'
import { useApiPagedQuery } from '../../api/useApiPagedQuery'
import { useAuth } from '../../auth/authContextState'
import { QueryState } from '../../shared/QueryState'
import { StatusBadge } from '../../shared/StatusBadge'
import { formatDateTime, formatNumber } from '../../shared/format'
import { operationError } from './helpers'

export function ReturnInspectionsPanel() {
  const { requestContext } = useAuth()
  const inspectionsQuery = useApiPagedQuery<ReturnInspection>('/api/v1/inventory/returns?size=100')
  const productsQuery = useApiPagedQuery<Product>('/api/v1/products?size=100')
  const locationsQuery = useApiPagedQuery<StockLocation>('/api/v1/stock-locations?size=100')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [disposition, setDisposition] = useState<'available' | 'disposed'>('available')
  const [destinationId, setDestinationId] = useState('')
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const inspections = inspectionsQuery.data ?? []
  const selected = inspections.find((inspection) => inspection.id === selectedId)
    ?? inspections.find((inspection) => inspection.status === 'inspection_pending')
    ?? inspections[0]
  const locations = locationsQuery.data ?? []
  const destinations = locations.filter((location) => location.locationType === 'central_warehouse')
  const variants = useMemo(() => (productsQuery.data ?? []).flatMap((product) => product.variants), [productsQuery.data])
  const variantsById = useMemo(() => new Map(variants.map((variant) => [variant.id, variant])), [variants])
  const locationsById = useMemo(
    () => new Map((locationsQuery.data ?? []).map((location) => [location.id, location])),
    [locationsQuery.data],
  )

  useEffect(() => {
    if (!destinationId && destinations[0]) setDestinationId(destinations[0].id)
  }, [destinationId, destinations])

  useEffect(() => {
    setReason('')
    setDisposition('available')
  }, [selected?.id])

  const submitDisposition = async (event: FormEvent) => {
    event.preventDefault()
    if (!requestContext || !selected || selected.status !== 'inspection_pending' || !reason.trim()) return
    setSaving(true)
    setFormError(null)
    try {
      const body: DisposeReturnRequest = {
        disposition,
        destinationStockLocationId: disposition === 'available' ? destinationId : null,
        reason: reason.trim(),
        idempotencyKey: crypto.randomUUID(),
      }
      await api.post<ReturnInspection, DisposeReturnRequest>(`/api/v1/inventory/returns/${selected.id}/disposition`, requestContext, body)
      setReason('')
      await inspectionsQuery.reload()
    } catch (caught) {
      setFormError(operationError(caught, '반품 판정을 저장하지 못했습니다.'))
    } finally {
      setSaving(false)
    }
  }

  const loading = inspectionsQuery.loading || productsQuery.loading || locationsQuery.loading
  const error = inspectionsQuery.error ?? productsQuery.error ?? locationsQuery.error

  return <section className="operations-section">
    <QueryState correlationId={inspectionsQuery.correlationId} error={error} loading={loading} onRetry={() => void Promise.all([inspectionsQuery.reload(), productsQuery.reload(), locationsQuery.reload()])} />
    {!loading && !error && <div className="operations-layout">
      <div className="panel table-panel"><table><thead><tr><th>접수 시각</th><th>상품</th><th>대기 위치</th><th className="numeric">수량</th><th>상태</th></tr></thead><tbody>{inspections.map((inspection) => {
        const variant = variantsById.get(inspection.productVariantId)
        return <tr className={selected?.id === inspection.id ? 'selected' : ''} key={inspection.id} onClick={() => setSelectedId(inspection.id)}><td>{formatDateTime(inspection.createdAt)}</td><td><strong>{variant?.displayName ?? '상품 정보 없음'}</strong><small>{variant?.sku ?? '상품 코드 미등록'}</small></td><td>{locationsById.get(inspection.stockLocationId)?.name ?? '대기 위치 정보 없음'}</td><td className="numeric strong">{formatNumber(inspection.quantity)}</td><td><StatusBadge status={inspection.status} /></td></tr>
      })}</tbody></table></div>
      <form className="panel compact-form operation-form" onSubmit={submitDisposition}>
        <div><p className="eyebrow">반품 확인</p><h2>{selected ? variantsById.get(selected.productVariantId)?.displayName ?? '상품 정보 없음' : '판정할 반품 선택'}</h2><p>판매 가능한 상품은 창고로 돌려보내고, 손상·오염 상품은 폐기로 기록합니다.</p></div>
        {selected?.status === 'inspection_pending' ? <>
          <label>판정<select value={disposition} onChange={(event) => setDisposition(event.target.value as 'available' | 'disposed')}><option value="available">판매 가능</option><option value="disposed">폐기</option></select></label>
          {disposition === 'available' && <label>재입고 창고<select required value={destinationId} onChange={(event) => setDestinationId(event.target.value)}><option value="">창고 선택</option>{destinations.map((location) => <option key={location.id} value={location.id}>{location.name}</option>)}</select></label>}
          <label>판정 사유<textarea aria-label="반품 판정 사유" required rows={3} placeholder={disposition === 'available' ? '예: 포장과 사용 기한 이상 없음' : '예: 외부 포장 파손 및 오염'} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
          {formError && <div className="form-error">{formError}</div>}
          <button className={disposition === 'disposed' ? 'danger-button' : 'primary-button'} disabled={saving || !reason.trim() || (disposition === 'available' && !destinationId)} type="submit">{saving ? '반영 중…' : disposition === 'available' ? '판매 가능 재입고' : '폐기 확정'}</button>
        </> : selected ? <div className="completed-operation"><StatusBadge status={selected.status} /><p>{selected.reason ?? '판정 사유 미등록'}</p><small>{formatDateTime(selected.inspectedAt)}</small></div> : <p className="muted">접수된 반품이 없습니다.</p>}
      </form>
    </div>}
  </section>
}
