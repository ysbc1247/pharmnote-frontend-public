import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { api, ApiError } from '../../api/client'
import type { Product, ProductCategory, ProductFamily, ProductFamilyChildInput, ProductFamilyInput } from '../../api/types'
import { useApiQuery } from '../../api/useApiQuery'
import { useApiPagedQuery } from '../../api/useApiPagedQuery'
import { useAuth } from '../../auth/authContextState'
import { AuditActionDialog } from '../../shared/AuditActionDialog'
import { QueryState } from '../../shared/QueryState'
import { StatusBadge } from '../../shared/StatusBadge'
import { formatCurrency, formatDate } from '../../shared/format'

export function ProductFamilyPanel({ initialSelectedId = null }: { initialSelectedId?: string | null }) {
  const { requestContext } = useAuth()
  const [query, setQuery] = useState('')
  const [activeFilter, setActiveFilter] = useState('all')
  const endpoint = `/api/v1/product-families?size=100${query.trim() ? `&query=${encodeURIComponent(query.trim())}` : ''}${activeFilter === 'all' ? '' : `&active=${activeFilter}`}`
  const familiesQuery = useApiPagedQuery<ProductFamily>(endpoint)
  const productsQuery = useApiPagedQuery<Product>('/api/v1/products?size=100')
  const [selectedId, setSelectedId] = useState<string | 'new' | null>(initialSelectedId)
  const selected = (familiesQuery.data ?? []).find((family) => family.id === selectedId) ?? null

  useEffect(() => {
    if (selectedId && selectedId !== 'new' && !selected && !familiesQuery.loading) setSelectedId(null)
  }, [familiesQuery.loading, selected, selectedId])

  return <section className="product-family-workspace" data-screen="ADM-PFG-LIST">
    <div className="panel product-family-list">
      <div className="product-family-toolbar">
        <div><p className="eyebrow">D-PRC-006</p><h2>제품군</h2><p>가격이 다른 관련 제품을 검색과 목록에서 묶어 표시합니다.</p></div>
        <button className="primary-button" onClick={() => setSelectedId('new')} type="button">새 제품군</button>
      </div>
      <div className="product-family-filters">
        <label>제품군 검색<input aria-label="제품군 검색" onChange={(event) => setQuery(event.target.value)} placeholder="제품군명, 코드, 하위 제품" value={query} /></label>
        <label>사용 상태<select onChange={(event) => setActiveFilter(event.target.value)} value={activeFilter}><option value="all">전체</option><option value="true">사용 중</option><option value="false">사용 중지</option></select></label>
      </div>
      <QueryState correlationId={familiesQuery.correlationId} empty={!familiesQuery.loading && !familiesQuery.error && (familiesQuery.data ?? []).length === 0} emptyTitle={query ? '검색 결과가 없습니다.' : '등록된 제품군이 없습니다.'} error={familiesQuery.error} loading={familiesQuery.loading} onRetry={() => void familiesQuery.reload()} />
      {(familiesQuery.data ?? []).length > 0 && <div className="family-table-wrap"><table className="family-table"><thead><tr><th>제품군명</th><th>카테고리</th><th>포함 제품</th><th>표시순서</th><th>상태</th><th>최종 수정</th><th>작업</th></tr></thead><tbody>{(familiesQuery.data ?? []).map((family) => <tr className={selectedId === family.id ? 'selected' : ''} key={family.id}><td><strong>{family.name}</strong><small>{family.familyCode ?? '코드 없음'}</small>{query && childMatch(family, query) && <em>하위 제품 일치: {childMatch(family, query)}</em>}</td><td>{family.categoryName ?? '미지정'}</td><td>{family.childProductCount}개</td><td>{family.displayOrder}</td><td><StatusBadge status={family.active ? 'active' : 'inactive'} /></td><td>{formatDate(family.updatedAt)}</td><td><button className="text-button" onClick={() => setSelectedId(family.id)} type="button">상세·편집</button></td></tr>)}</tbody></table></div>}
    </div>
    {(selectedId === 'new' || selected) && <ProductFamilyEditor family={selected} onClose={() => setSelectedId(null)} onSaved={async (id) => { await familiesQuery.reload(); setSelectedId(id) }} products={productsQuery.data ?? []} requestContext={requestContext} />}
    {!selectedId && <div className="panel family-guidance" data-screen="ADM-PFG-DETAIL"><p className="eyebrow">제품군 상세</p><h2>제품군을 선택해 주세요.</h2><p>하위 제품별 가격, 규격과 연결 상태를 비교하고 표시순서를 관리할 수 있습니다.</p><ul><li>제품군에는 가격을 저장하지 않습니다.</li><li>비활성화해도 하위 제품과 거래 이력은 유지됩니다.</li><li>사용 중인 제품군에는 활성 제품이 2개 이상 필요합니다.</li></ul></div>}
  </section>
}

function ProductFamilyEditor({ family, products, requestContext, onSaved, onClose }: {
  family: ProductFamily | null
  products: Product[]
  requestContext: ReturnType<typeof useAuth>['requestContext']
  onSaved: (id: string) => Promise<void>
  onClose: () => void
}) {
  const [familyCode, setFamilyCode] = useState(family?.familyCode ?? '')
  const [name, setName] = useState(family?.name ?? '')
  const [categoryId, setCategoryId] = useState(family?.categoryId ?? '')
  const categoriesQuery = useApiQuery<ProductCategory[]>('/api/v1/product-categories?active=true')
  const [displayOrder, setDisplayOrder] = useState(String(family?.displayOrder ?? 0))
  const [memo, setMemo] = useState(family?.memo ?? '')
  const [active, setActive] = useState(family?.active ?? true)
  const [children, setChildren] = useState<ProductFamilyChildInput[]>(family?.children.map((child) => ({ productId: child.productId, displayOrder: child.familyDisplayOrder })) ?? [])
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [deactivating, setDeactivating] = useState(false)
  const selectedProducts = useMemo(() => children.map((child) => products.find((product) => product.id === child.productId)).filter(Boolean) as Product[], [children, products])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!requestContext) return
    if (active && selectedProducts.filter((product) => product.status === 'active').length < 2) {
      setError('제품군을 사용하려면 사용 중인 하위 제품을 2개 이상 연결해 주세요.')
      return
    }
    setSaving(true); setError(null)
    try {
      const input: ProductFamilyInput = { familyCode: familyCode.trim() || null, name: name.trim(), categoryId: categoryId || null, displayOrder: Number(displayOrder), memo: memo.trim() || null, active, products: children }
      if (!family) {
        const response = await api.post<ProductFamily, ProductFamilyInput>('/api/v1/product-families', requestContext, input)
        await onSaved(response.data.id)
      } else {
        const response = await api.patch<ProductFamily, Omit<ProductFamilyInput, 'active' | 'products'> & { entityVersion: number; changeReason: string }>(`/api/v1/product-families/${family.id}`, requestContext, { familyCode: input.familyCode, name: input.name, categoryId: input.categoryId, displayOrder: input.displayOrder, memo: input.memo, entityVersion: family.entityVersion, changeReason: '제품군 정보 및 표시순서 변경' })
        const childrenResponse = await api.put<ProductFamily, { products: ProductFamilyChildInput[]; entityVersion: number; changeReason: string }>(`/api/v1/product-families/${family.id}/products`, requestContext, { products: children, entityVersion: response.data.entityVersion, changeReason: '하위 제품 연결 및 순서 변경' })
        await onSaved(childrenResponse.data.id)
      }
    } catch (caught) { setError(errorMessage(caught)) } finally { setSaving(false) }
  }

  const deactivate = async (reason: string) => {
    if (!requestContext || !family) return
    setSaving(true); setError(null)
    try {
      await api.post<ProductFamily, { entityVersion: number; changeReason: string }>(`/api/v1/product-families/${family.id}/deactivate`, requestContext, { entityVersion: family.entityVersion, changeReason: reason })
      setDeactivating(false); await onSaved(family.id)
    } catch (caught) { setError(errorMessage(caught)) } finally { setSaving(false) }
  }

  return <><form className="panel compact-form family-editor" data-screen={family ? 'ADM-PFG-DETAIL' : 'ADM-PFG-CREATE'} onSubmit={submit}>
    <div className="family-editor-heading"><div><p className="eyebrow">{family ? '제품군 상세·편집' : '새 제품군'}</p><h2>{family?.name ?? '제품군 등록'}</h2><p>제품군은 묶음 표시와 검색 순서만 관리하며 가격은 하위 제품에서 변경합니다.</p></div><button aria-label="닫기" className="icon-button" onClick={onClose} type="button">×</button></div>
    <div className="form-row"><label>제품군명<input required value={name} onChange={(event) => setName(event.target.value)} /></label><label>제품군코드<input value={familyCode} onChange={(event) => setFamilyCode(event.target.value)} /></label></div>
    <div className="form-row"><label>카테고리<select value={categoryId} onChange={(event) => setCategoryId(event.target.value)}><option value="">카테고리 없음</option>{(categoriesQuery.data ?? []).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label><label>표시순서<input min="0" required type="number" value={displayOrder} onChange={(event) => setDisplayOrder(event.target.value)} /></label></div>
    <label>관리자 메모<textarea rows={3} value={memo} onChange={(event) => setMemo(event.target.value)} /></label>
    {!family && <label className="checkbox-field"><input checked={active} onChange={(event) => setActive(event.target.checked)} type="checkbox" />등록 즉시 사용</label>}
    <fieldset className="family-child-selector"><legend>하위 제품 및 표시순서</legend><p>가격 차이는 정상입니다. 제품별 가격·규격·거래처·매입처 설정은 그대로 유지됩니다.</p>{products.map((product) => { const child = children.find((item) => item.productId === product.id); const assignedElsewhere = product.productFamilyId && product.productFamilyId !== family?.id; return <div className={`family-child-row ${assignedElsewhere ? 'disabled' : ''}`} key={product.id}><label className="checkbox-field"><input checked={Boolean(child)} disabled={Boolean(assignedElsewhere)} onChange={(event) => setChildren(event.target.checked ? [...children, { productId: product.id, displayOrder: (children.length + 1) * 10 }] : children.filter((item) => item.productId !== product.id))} type="checkbox" /><span><strong>{product.name}</strong><small>{product.code ?? '코드 없음'} · 규격 {product.variants.length}개 · {formatCurrency(product.defaultSalePrice)}</small></span></label>{child && <label>순서<input min="0" onChange={(event) => setChildren(children.map((item) => item.productId === product.id ? { ...item, displayOrder: Number(event.target.value) } : item))} type="number" value={child.displayOrder} /></label>}{assignedElsewhere && <em>다른 제품군에 연결됨</em>}</div>})}</fieldset>
    {error && <div className="form-error" role="alert">{error}</div>}
    <div className="form-actions">{family?.active && <button className="danger-button" onClick={() => setDeactivating(true)} type="button">사용 중지</button>}<button className="secondary-button" onClick={onClose} type="button">취소</button><button className="primary-button" disabled={saving} type="submit">{saving ? '저장 중…' : '저장'}</button></div>
  </form><AuditActionDialog busy={saving} confirmLabel="제품군 사용 중지" danger description="묶음 표시만 해제됩니다. 하위 제품, 가격, 취급 설정, 재고와 거래 이력은 변경되지 않으며 활성 제품은 독립적으로 표시됩니다." error={error} onCancel={() => setDeactivating(false)} onConfirm={deactivate} open={deactivating} title={`${family?.name ?? '제품군'} 사용 중지`} /></>
}

function childMatch(family: ProductFamily, query: string) {
  const term = query.trim().toLowerCase()
  return family.children.find((child) => `${child.name} ${child.code ?? ''} ${child.variants.map((variant) => `${variant.displayName} ${variant.sku ?? ''}`).join(' ')}`.toLowerCase().includes(term))?.name
}

function errorMessage(caught: unknown) {
  if (caught instanceof ApiError) {
    if (caught.isConflict) return '다른 관리자가 먼저 변경했습니다. 최신 내용을 다시 불러온 뒤 다시 시도해 주세요.'
    if (caught.isPermissionDenied) return '제품군을 변경할 권한이 없습니다.'
    return caught.message
  }
  return '제품군 정보를 저장하지 못했습니다. 입력 내용을 유지했으니 다시 시도해 주세요.'
}
