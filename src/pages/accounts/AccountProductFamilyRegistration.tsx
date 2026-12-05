import { useState } from 'react'
import { api, ApiError } from '../../api/client'
import type { BulkUpsertAccountProductsRequest } from '../../api/generated'
import type { AccountProductMapping, ProductFamily } from '../../api/types'
import { useApiPagedQuery } from '../../api/useApiPagedQuery'
import { useAuth } from '../../auth/authContextState'
import { QueryState } from '../../shared/QueryState'
import { useScopedOperation } from '../../shared/useScopedOperation'

export function AccountProductFamilyRegistration({ accountId, mappings, onReload }: { accountId: string; mappings: AccountProductMapping[]; onReload: () => Promise<void> }) {
  const { requestContext, session, tenantSubdomain } = useAuth()
  const families = useApiPagedQuery<ProductFamily>('/api/v1/product-families?active=true')
  const operation = useScopedOperation(`${session?.user.id}:${tenantSubdomain}:${accountId}`)
  const [familyId, setFamilyId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [needsReview, setNeedsReview] = useState(false)
  const family = families.data?.find(item => item.id === familyId)
  const missing = family?.children.filter(child => child.status === 'active' && !mappings.some(mapping => mapping.productId === child.productId)) ?? []

  async function register() {
    if (!requestContext || !missing.length || needsReview) return
    const active = operation.begin()
    if (!active) return
    const body: BulkUpsertAccountProductsRequest = { products: missing.map(child => ({ productId: child.productId, settings: { accountDefaultPrice: null, accountSalePriceEffectiveFrom: null, displayOrder: child.familyDisplayOrder, status: 'active' } })) }
    setBusy(true)
    setError(null)
    try {
      await api.put<AccountProductMapping[], BulkUpsertAccountProductsRequest>(`/api/v1/accounts/${accountId}/products`, requestContext, body)
      if (!active.isCurrent()) return
      await onReload()
      if (active.isCurrent()) setFamilyId('')
    } catch (caught) {
      if (!active.isCurrent()) return
      setNeedsReview(true)
      setError(caught instanceof ApiError ? caught.message : '저장 결과를 확인하지 못했습니다. 최신 정보를 확인해 주세요.')
    } finally {
      if (active.isCurrent()) setBusy(false)
      active.finish()
    }
  }

  async function review() {
    const active = operation.begin()
    if (!active) return
    setBusy(true)
    try { await onReload(); if (active.isCurrent()) { setFamilyId(''); setNeedsReview(false); setError(null) } }
    finally { if (active.isCurrent()) setBusy(false); active.finish() }
  }

  return <div className="account-family-registration"><QueryState loading={families.loading} error={families.error} empty={false} onRetry={families.reload} /><label>제품군 일괄 등록<select disabled={busy || needsReview} value={familyId} onChange={event => setFamilyId(event.target.value)}><option value="">제품군 선택</option>{families.data?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><p>등록되지 않은 활성 제품만 가격 없이 추가합니다. 기존 취급 상태와 가격은 유지됩니다.</p>{family && <span>새로 등록할 제품 {missing.length}개</span>}{error && <div className="form-error" role="alert">{error}</div>}<button className="secondary-button" disabled={busy || needsReview || !missing.length} onClick={() => void register()} type="button">{busy ? '처리 중…' : '미등록 제품 추가'}</button>{needsReview && <button className="secondary-button" disabled={busy} onClick={() => void review()} type="button">최신 정보 확인</button>}</div>
}
