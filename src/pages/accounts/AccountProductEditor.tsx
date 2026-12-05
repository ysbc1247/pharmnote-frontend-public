import { useState, type FormEvent } from 'react'
import { api, ApiError } from '../../api/client'
import type { BulkAccountProductItemRequest, UpsertAccountProductRequest } from '../../api/generated'
import type { AccountProductMapping, Product } from '../../api/types'
import { useAuth } from '../../auth/authContextState'
import { AuditActionDialog } from '../../shared/AuditActionDialog'
import { formatCurrency } from '../../shared/format'
import { isWholeWonProposalPrice } from '../../shared/proposalPrice'
import { useDialogFocus } from '../../shared/useDialogFocus'
import { useScopedOperation } from '../../shared/useScopedOperation'

interface Props {
  accountId: string
  existingMappings: AccountProductMapping[]
  mapping: AccountProductMapping | null
  products: Product[]
  statusOnly?: boolean
  onClose: () => void
  onReload: () => Promise<void>
}

export function AccountProductEditor({ accountId, existingMappings, mapping, products, statusOnly = false, onClose, onReload }: Props) {
  const { requestContext, session, tenantSubdomain } = useAuth()
  const operation = useScopedOperation(`${session?.user.id}:${tenantSubdomain}:${accountId}:${mapping?.id ?? 'new'}`)
  const [productId, setProductId] = useState(mapping?.productId ?? '')
  const [price, setPrice] = useState(mapping?.accountDefaultPrice == null ? '' : String(mapping.accountDefaultPrice))
  const [effectiveFrom, setEffectiveFrom] = useState(mapping?.accountSalePriceEffectiveFrom ?? '')
  const [displayOrder, setDisplayOrder] = useState(String(mapping?.displayOrder ?? 0))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmation, setConfirmation] = useState<UpsertAccountProductRequest | null>(null)
  const [conflict, setConflict] = useState(false)
  const focus = useDialogFocus<HTMLFormElement>({ onDismiss: onClose, busy: saving || confirmation !== null })
  const product = products.find(item => item.id === productId)
  const choices = products.filter(item => item.status === 'active' && (item.id === mapping?.productId || !existingMappings.some(existing => existing.productId === item.id)))
  const targetStatus = statusOnly ? mapping?.status === 'active' ? 'inactive' : 'active' : mapping?.status ?? 'active'

  function prepare(event: FormEvent) {
    event.preventDefault()
    if (saving || confirmation || !productId || conflict) return
    if (mapping && (!Number.isSafeInteger(mapping.versionToken) || mapping.versionToken! < 0)) { setError('최신 제품 정보를 불러온 뒤 다시 열어 주세요.'); return }
    if (price !== '' && (!isWholeWonProposalPrice(price) || Number(price) <= 0)) { setError('거래처 단가는 0보다 큰 원 단위 정수로 입력해 주세요.'); return }
    if ((price !== '') !== (effectiveFrom !== '') || (effectiveFrom && !validDate(effectiveFrom))) { setError('거래처 단가와 올바른 적용 시작일을 함께 입력하거나 함께 비워 주세요.'); return }
    if (!/^\d+$/.test(displayOrder) || !Number.isSafeInteger(Number(displayOrder)) || Number(displayOrder) > 2147483647) { setError('표시 순서는 0 이상의 정수로 입력해 주세요.'); return }
    const body: UpsertAccountProductRequest = {
      accountDefaultPrice: price === '' ? null : Number(price), accountSalePriceEffectiveFrom: effectiveFrom || null,
      displayOrder: Number(displayOrder), status: targetStatus, ...(mapping ? { versionToken: mapping.versionToken } : {}),
    }
    setError(null)
    const priceChanged = body.accountDefaultPrice !== (mapping?.accountDefaultPrice ?? null)
      || body.accountSalePriceEffectiveFrom !== (mapping?.accountSalePriceEffectiveFrom ?? null)
    if (priceChanged || statusOnly) setConfirmation(body)
    else void save(body)
  }

  async function save(body: UpsertAccountProductRequest, reason?: string) {
    if (!requestContext || conflict) return
    const active = operation.begin()
    if (!active) return
    setSaving(true)
    setError(null)
    try {
      const request = { ...body, ...(reason ? { changeReason: reason } : {}) }
      const path = `/api/v1/accounts/${accountId}/products/${productId}`
      if (!mapping) await api.post<AccountProductMapping, BulkAccountProductItemRequest>(`/api/v1/accounts/${accountId}/products`, requestContext, { productId, settings: request })
      else await api.put<AccountProductMapping, UpsertAccountProductRequest>(path, requestContext, request)
      if (!active.isCurrent()) return
      await onReload()
      if (active.isCurrent()) onClose()
    } catch (caught) {
      if (!active.isCurrent()) return
      if (caught instanceof ApiError && caught.isConflict) {
        setConflict(true)
        setError('다른 변경이 먼저 저장되었을 수 있습니다. 입력 내용은 유지됩니다. 창을 닫고 최신 정보를 확인한 뒤 다시 편집해 주세요.')
      } else setError(caught instanceof Error ? caught.message : '취급 제품을 저장하지 못했습니다.')
    } finally {
      if (active.isCurrent()) setSaving(false)
      active.finish()
    }
  }

  function close() { if (!saving && !confirmation) onClose() }
  return <div className="account-drawer-overlay" role="presentation">
    <form {...focus} role="dialog" aria-modal="true" aria-labelledby="account-product-editor-title" className="account-product-drawer" onSubmit={prepare}>
      <header><h2 id="account-product-editor-title">{statusOnly ? targetStatus === 'active' ? '취급 제품 재활성화' : '취급 제품 비활성화' : mapping ? '취급 제품 수정' : '취급 제품 등록'}</h2><button aria-label="취급 제품 편집 닫기" disabled={saving || confirmation !== null} onClick={close} type="button">✕</button></header>
      <div className="account-product-fields">
        <label>제품{mapping ? <strong>{product?.name ?? '제품 정보 없음'}</strong> : <select required value={productId} disabled={saving || confirmation !== null} onChange={event => setProductId(event.target.value)}><option value="">제품 선택</option>{choices.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select>}</label>
        <label>거래처 단가<input disabled={statusOnly || saving || confirmation !== null} type="number" min="1" step="1" placeholder="미설정" value={price} onChange={event => setPrice(event.target.value)} /><small>선택 항목 · 0보다 큰 원 단위 정수</small></label>
        <label>적용 시작일<input disabled={statusOnly || saving || confirmation !== null} type="date" value={effectiveFrom} onChange={event => setEffectiveFrom(event.target.value)} /><small>가격과 적용 시작일을 함께 입력해 주세요.</small></label>
        <label>표시 순서<input disabled={statusOnly || saving || confirmation !== null} required type="number" min="0" max="2147483647" step="1" value={displayOrder} onChange={event => setDisplayOrder(event.target.value)} /></label>
        {statusOnly && <p className="inline-notice">{targetStatus === 'inactive' ? '취급을 중지해도 기존 가격과 거래 이력은 보존됩니다.' : '저장된 가격과 적용 시작일을 유지하며 취급을 다시 시작합니다.'}</p>}
        {error && <div role="alert" className="form-error">{error}</div>}
        {conflict && <button className="secondary-button" onClick={() => void onReload()} type="button">최신 정보 새로고침</button>}
      </div>
      <footer><button className="secondary-button" disabled={saving || confirmation !== null} onClick={close} type="button">취소</button><button className="primary-button small" disabled={saving || !productId || conflict || confirmation !== null} type="submit">{saving ? '저장 중…' : statusOnly ? '상태 변경 확인' : '저장'}</button></footer>
    </form>
    <AuditActionDialog open={confirmation !== null} title={statusOnly ? '취급 상태 변경' : '거래처 단가 변경'} description="저장할 내용을 확인하고 변경 사유를 입력해 주세요." confirmLabel="변경 저장" busy={saving} confirmDisabled={conflict} error={error} onCancel={() => setConfirmation(null)} onConfirm={reason => confirmation ? save(confirmation, reason) : undefined}>
      {confirmation && <dl className="impact-summary"><div><dt>제품</dt><dd>{product?.name ?? '제품 정보 없음'}</dd></div><div><dt>거래처 단가</dt><dd>{confirmation.accountDefaultPrice == null ? '미설정' : formatCurrency(confirmation.accountDefaultPrice)}</dd></div><div><dt>적용 시작일</dt><dd>{confirmation.accountSalePriceEffectiveFrom ?? '미설정'}</dd></div><div><dt>변경 후 상태</dt><dd>{targetStatus === 'active' ? '사용 중' : '사용 중지'}</dd></div></dl>}
    </AuditActionDialog>
  </div>
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}
