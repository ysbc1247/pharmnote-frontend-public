import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { api } from '../../api/client'
import type { UpdateOrderRequest } from '../../api/generated'
import type { Account, OrderRequest, Product } from '../../api/types'
import { useApiPagedQuery } from '../../api/useApiPagedQuery'
import { useAuth } from '../../auth/authContextState'
import { QueryState } from '../../shared/QueryState'
import { StatusBadge } from '../../shared/StatusBadge'
import { formatDateTime, formatNumber } from '../../shared/format'
import { operationError } from './helpers'

export function BackordersPanel() {
  const { requestContext } = useAuth()
  const accountsQuery = useApiPagedQuery<Account>('/api/v1/accounts?size=100')
  const productsQuery = useApiPagedQuery<Product>('/api/v1/products?size=100')
  const [accountId, setAccountId] = useState('')
  const ordersQuery = useApiPagedQuery<OrderRequest>(accountId ? `/api/v1/accounts/${accountId}/order-requests?size=100` : null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [fulfilledQuantity, setFulfilledQuantity] = useState('0')
  const [fulfillmentMethod, setFulfillmentMethod] = useState('revisit')
  const [status, setStatus] = useState('open')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const accounts = accountsQuery.data ?? []
  const orders = ordersQuery.data ?? []
  const selected = orders.find((order) => order.id === selectedId)
    ?? orders.find((order) => order.status === 'open' || order.status === 'partially_fulfilled')
    ?? orders[0]
  const variants = useMemo(() => (productsQuery.data ?? []).flatMap((product) => product.variants), [productsQuery.data])
  const variantsById = useMemo(() => new Map(variants.map((variant) => [variant.id, variant])), [variants])

  useEffect(() => {
    if (!accountId && accountsQuery.data?.[0]) setAccountId(accountsQuery.data[0].id)
  }, [accountId, accountsQuery.data])

  useEffect(() => {
    setSelectedId(null)
  }, [accountId])

  useEffect(() => {
    if (!selected) return
    setFulfilledQuantity(String(selected.fulfilledQuantity))
    setFulfillmentMethod(selected.fulfillmentMethod ?? 'revisit')
    setStatus(selected.status)
    setNote(selected.note ?? '')
    setFormError(null)
  }, [selected])

  const changeStatus = (nextStatus: string) => {
    setStatus(nextStatus)
    if (!selected) return
    if (nextStatus === 'open') {
      setFulfilledQuantity('0')
      setFulfillmentMethod('revisit')
    } else if (nextStatus === 'partially_fulfilled') {
      setFulfilledQuantity(String(Math.max(1, Math.min(selected.fulfilledQuantity || 1, selected.requestedQuantity - 1))))
      setFulfillmentMethod(selected.fulfillmentMethod && selected.fulfillmentMethod !== 'cancelled' ? selected.fulfillmentMethod : 'revisit')
    } else if (nextStatus === 'fulfilled') {
      setFulfilledQuantity(String(selected.requestedQuantity))
      setFulfillmentMethod(selected.fulfillmentMethod && selected.fulfillmentMethod !== 'cancelled' ? selected.fulfillmentMethod : 'revisit')
    } else {
      setFulfillmentMethod('cancelled')
    }
  }

  const saveOrder = async (event: FormEvent) => {
    event.preventDefault()
    if (!requestContext || !selected) return
    setSaving(true)
    setFormError(null)
    try {
      const body: UpdateOrderRequest = {
        fulfilledQuantity: Number(fulfilledQuantity),
        fulfillmentMethod: status === 'open' ? null : fulfillmentMethod,
        status,
        note: note.trim() || null,
      }
      await api.put<OrderRequest, UpdateOrderRequest>(`/api/v1/order-requests/${selected.id}`, requestContext, body)
      await ordersQuery.reload()
    } catch (caught) {
      setFormError(operationError(caught, '미출고 후속 상태를 저장하지 못했습니다.'))
    } finally {
      setSaving(false)
    }
  }

  const loading = accountsQuery.loading || productsQuery.loading || ordersQuery.loading
  const error = accountsQuery.error ?? productsQuery.error ?? ordersQuery.error

  return <section className="operations-section">
    <div className="operations-filter"><label>약국<select aria-label="미출고 약국 선택" value={accountId} onChange={(event) => setAccountId(event.target.value)}><option value="">약국 선택</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label></div>
    <QueryState correlationId={ordersQuery.correlationId} error={error} loading={loading} onRetry={() => void Promise.all([accountsQuery.reload(), productsQuery.reload(), ordersQuery.reload()])} />
    {!loading && !error && <div className="operations-layout">
      <div className="panel table-panel"><table><thead><tr><th>요청 시각</th><th>상품</th><th className="numeric">요청</th><th className="numeric">처리</th><th>상태</th></tr></thead><tbody>{orders.map((order) => {
        const variant = variantsById.get(order.productVariantId)
        return <tr className={selected?.id === order.id ? 'selected' : ''} key={order.id} onClick={() => setSelectedId(order.id)}><td>{formatDateTime(order.requestedAt)}</td><td><strong>{variant?.displayName ?? '상품 정보 없음'}</strong><small>{variant?.sku ?? '상품 코드 미등록'}</small></td><td className="numeric">{formatNumber(order.requestedQuantity)}</td><td className="numeric">{formatNumber(order.fulfilledQuantity)}</td><td><StatusBadge status={order.status} /></td></tr>
      })}</tbody></table></div>
      <form className="panel compact-form operation-form" onSubmit={saveOrder}>
        <div><p className="eyebrow">미출고 후속</p><h2>{selected ? variantsById.get(selected.productVariantId)?.displayName ?? '상품 정보 없음' : '처리할 요청 선택'}</h2><p>재방문·택배 처리 수량을 기록하거나 약국 협의 후 요청을 취소합니다.</p></div>
        {selected ? <>
          <label>처리 상태<select value={status} onChange={(event) => changeStatus(event.target.value)}><option value="open">처리 전</option>{selected.requestedQuantity > 1 && <option value="partially_fulfilled">부분 처리</option>}<option value="fulfilled">전체 처리</option><option value="cancelled">요청 취소</option></select></label>
          <label>처리 수량<input disabled={status === 'open' || status === 'fulfilled'} max={selected.requestedQuantity} min="0" required type="number" value={fulfilledQuantity} onChange={(event) => setFulfilledQuantity(event.target.value)} /></label>
          {status !== 'open' && status !== 'cancelled' && <label>처리 방법<select value={fulfillmentMethod} onChange={(event) => setFulfillmentMethod(event.target.value)}><option value="revisit">다음 방문</option><option value="courier">택배 발송</option></select></label>}
          <label>메모<textarea aria-label="미출고 처리 메모" rows={3} placeholder="처리 결과나 약국과 협의한 내용을 기록해 주세요." value={note} onChange={(event) => setNote(event.target.value)} /></label>
          {formError && <div className="form-error">{formError}</div>}
          <button className={status === 'cancelled' ? 'danger-button' : 'primary-button'} disabled={saving} type="submit">{saving ? '저장 중…' : '후속 상태 저장'}</button>
        </> : <p className="muted">선택한 약국의 미출고 요청이 없습니다.</p>}
      </form>
    </div>}
  </section>
}
