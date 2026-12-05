import { lazy, Suspense, useEffect, useLayoutEffect, useRef } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import type { Product, ProductFamily } from '../api/types'
import { useApiPagedQuery } from '../api/useApiPagedQuery'
import { usePagedApiQuery } from '../api/usePagedApiQuery'
import { useApiQuery } from '../api/useApiQuery'
import { useAuth } from '../auth/authContextState'
import { useProductManagement } from '../auth/useProductManagement'
import { PageHeader } from '../shared/PageHeader'
import { QueryState } from '../shared/QueryState'
import { CompositionSearchInput } from '../shared/CompositionSearchInput'
import { CatalogAdminPanel } from './catalog/CatalogAdminPanel'
import { ProductFamilyPanel } from './catalog/ProductFamilyPanel'
import '../styles/source-parity.css'
import { ProductListTable } from './catalog/ProductListTable'
import { CatalogHierarchyList } from './catalog/CatalogHierarchyList'
import { ProductDetailWorkspace } from './catalog/ProductDetailWorkspace'

const CatalogBulkWorkspace = lazy(() => import('./catalog/CatalogBulkWorkspace').then((module) => ({ default: module.CatalogBulkWorkspace })))

export function CatalogPage() {
  const { hasRole, session, requestContext } = useAuth()
  const { canManageProducts, loading: capabilityLoading } = useProductManagement()
  const navigate = useNavigate()
  const { resourceId } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const pendingParams = useRef(searchParams)
  useLayoutEffect(() => { pendingParams.current = searchParams }, [searchParams])
  const search = searchParams.get('q') ?? ''
  const requestedReadiness = searchParams.get('readiness') ?? ''
  const readiness = ['ready', 'not-ready', 'missing-price'].includes(requestedReadiness) ? requestedReadiness : ''
  const requestedView = searchParams.get('view')
  const view = requestedView === 'hierarchy' || requestedView === 'families' || requestedView === 'bulk' ? requestedView : 'products'
  useEffect(() => {
    if (requestedView !== 'import') return
    const next = new URLSearchParams(searchParams)
    next.delete('view')
    setSearchParams(next, { replace: true })
  }, [requestedView, searchParams, setSearchParams])
  const selectedId = resourceId && resourceId !== 'new' ? resourceId : null
  const creating = resourceId === 'new'
  const copyId = creating ? searchParams.get('copy') : null
  const copyQuery = useApiQuery<Product>(copyId ? `/api/v1/products/${encodeURIComponent(copyId)}` : null)
  const query = usePagedApiQuery<Product>(selectedId ? null : '/api/v1/products')
  const detailQuery = useApiQuery<Product>(selectedId ? `/api/v1/products/${encodeURIComponent(selectedId)}` : null)
  const familiesQuery = useApiPagedQuery<ProductFamily>(!selectedId && (view === 'products' || view === 'hierarchy') ? '/api/v1/product-families?size=100' : null)
  const selected = (query.data ?? []).find((product) => product.id === selectedId) ?? null
  const category = searchParams.get('category') ?? ''
  const familyFilter = searchParams.get('familyFilter') ?? ''
  const status = searchParams.get('status') ?? 'active'
  const page = Math.max(1, Number(searchParams.get('page')) || 1)
  const needle = search.trim().toLocaleLowerCase('ko-KR')
  const categories = [...new Map((query.data ?? []).map(product => [product.categoryId, product.categoryName ?? '미지정'])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'ko-KR'))
  const visibleProducts = (query.data ?? []).filter(product => {
    const family = (familiesQuery.data ?? []).find(item => item.id === product.productFamilyId)
    const words = [product.name, product.productNameAbbr, product.code, product.manufacturerName, product.categoryName, family?.name, family?.familyCode, ...product.variants.flatMap(variant => [variant.displayName, variant.sku, variant.variantCode, variant.variantName, variant.specificationText, variant.barcode, ...variant.packUnits.map(pack => pack.name)])]
    return (!category || product.categoryId === category)
      && (!familyFilter || (familyFilter === 'none' ? !product.productFamilyId : familyFilter === 'any' ? Boolean(product.productFamilyId) : product.productFamilyId === familyFilter))
      && (!status || product.status === status)
      && (!needle || words.some(word => word?.toLocaleLowerCase('ko-KR').includes(needle)))
      && (!readiness || (readiness === 'ready' ? product.activationReady === true : readiness === 'not-ready' ? product.activationReady === false : product.status === 'active' && product.hasCurrentDefaultSalePrice === false))
  })

  if (selectedId && hasRole('admin', 'sales_rep')) {
    return <main className="page product-detail-page"><QueryState correlationId={detailQuery.correlationId} error={detailQuery.error} loading={detailQuery.loading && !detailQuery.data} onRetry={() => void detailQuery.reload()} />{!detailQuery.error && detailQuery.data && <ProductDetailWorkspace canManage={canManageProducts} key={`${requestContext?.tenantSubdomain}:${session?.user.id}:${selectedId}`} product={detailQuery.data} onReload={detailQuery.reload} onBack={() => navigate(productPath(null, searchParams))} />}</main>
  }

  return (
    <main className="page">
      <PageHeader
        eyebrow="기준 정보"
        title="제품 관리"
        description="판매 상품의 포장 단위, 상품 코드와 기준 판매가를 확인합니다."
        actions={
          <div className="page-action-group catalog-page-actions">
            {canManageProducts && <button className="secondary-button catalog-create-button" onClick={() => navigate('/admin/products/new')} type="button"><span aria-hidden="true">＋</span> 제품 등록</button>}
            {canManageProducts && <button className="primary-button catalog-bulk-button" onClick={() => changeView('bulk')} type="button"><span aria-hidden="true">▦</span> 제품 대량 등록</button>}

          </div>
        }
      />
      {creating && !canManageProducts && <QueryState loading={capabilityLoading} error={capabilityLoading ? null : '제품 등록 권한이 없습니다. 관리자에게 제품관리 권한을 확인해 주세요.'} />}
      {canManageProducts && <div className="catalog-view-tabs source-catalog-tabs" role="tablist" aria-label="제품 관리 보기">{catalogViews.map((item) => <button aria-label={item.label} aria-selected={view === item.value} className={view === item.value ? 'active' : ''} key={item.value} onClick={() => changeView(item.value)} role="tab" type="button">{item.label}</button>)}</div>}
      {view === 'bulk' && canManageProducts ? <Suspense fallback={<QueryState error={null} loading />}><CatalogBulkWorkspace key={`${requestContext?.tenantSubdomain}:${session?.user.id}:bulk`} onClose={() => changeView('products')} onReload={query.reload} /></Suspense> : view === 'families' && canManageProducts ? <ProductFamilyPanel initialSelectedId={searchParams.get('family')} /> : <>
      {!(creating || selected) && <section className="source-list-filters" aria-label="제품 목록 필터">
        <CompositionSearchInput id="catalog-product-search" name="product-search" label="제품 검색" onCommit={updateSearch} placeholder="제품명, 판매표시명, 코드, 규격 검색" type="search" value={search} />
        <select aria-label="제품 카테고리" value={category} onChange={event => updateParam('category', event.target.value)}><option value="">전체 카테고리</option>{categories.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
        <select aria-label="제품군 필터" value={familyFilter} onChange={event => updateParam('familyFilter', event.target.value)}><option value="">제품군 전체</option><option value="none">제품군 미지정</option><option value="any">제품군 지정</option>{(familiesQuery.data ?? []).map(family => <option key={family.id} value={family.id}>{family.name}</option>)}</select>
        <select aria-label="제품 상태" value={status} onChange={event => updateParam('status', event.target.value)}><option value="">전체 상태</option><option value="active">사용 중</option><option value="inactive">사용 중지</option></select>
        <select aria-label="판매 준비 상태" value={readiness} onChange={event => updateParam('readiness', event.target.value)}><option value="">활성 준비 전체</option><option value="ready">준비 충족</option><option value="not-ready">활성화 조건 미충족</option><option value="missing-price">현재 유효 판매가격 없음</option></select>
        <button className="secondary-button" type="button" onClick={() => { const next = new URLSearchParams(pendingParams.current); ['q', 'category', 'familyFilter', 'status', 'readiness', 'page'].forEach(key => next.delete(key)); commitParams(next) }}>필터 초기화</button>
      </section>}
      <QueryState
        correlationId={query.correlationId ?? familiesQuery.correlationId}
        error={query.error}
        loading={query.loading}
        onRetry={() => void Promise.all([query.reload(), familiesQuery.reload()])}
      />
      {familiesQuery.error && <QueryState error={`제품군 정보를 불러오지 못했습니다. ${familiesQuery.error}`} loading={false} onRetry={() => void familiesQuery.reload()} />}
      {(creating || (!query.loading && !query.error)) && (
        <section className="source-master-workspace">
          {!(creating || selected) && (view === 'hierarchy' ? <CatalogHierarchyList key={`${requestContext?.tenantSubdomain}:${session?.user.id}`} stateKey={`pharmnote.catalog.hierarchy:${requestContext?.tenantSubdomain}:${session?.user.id}`} canManage={canManageProducts} families={readiness ? (familiesQuery.data ?? []).filter(family => visibleProducts.some(product => product.productFamilyId === family.id)) : familiesQuery.data ?? []} filtered={Boolean(readiness || category || familyFilter || status || needle)} onManageFamily={(familyId) => changeView('families', familyId)} onManageProduct={(productId, target) => { const next = new URLSearchParams(searchParams); if (target) { next.set('tab', target.edit); next.set('edit', 'true'); next.set('variant', target.variantId); if (target.packId) next.set('pack', target.packId); else next.delete('pack') } navigate(productPath(productId, next)) }} products={visibleProducts} search={search} selectedProductId={null} /> : <ProductListTable timeZone={session?.tenant.timezone} products={visibleProducts} families={familiesQuery.data ?? []} page={page} onPageChange={value => updateParam('page', String(value))} onOpen={id => navigate(productPath(id, searchParams))} />)}
          {(creating || selected) && <button className="secondary-button source-list-back" onClick={() => navigate(productPath(null, searchParams))} type="button">← 제품 목록</button>}
          {canManageProducts && creating && <><QueryState error={copyQuery.error} loading={copyQuery.loading} onRetry={() => void copyQuery.reload()} />{(!copyId || copyQuery.data) && <Suspense fallback={<QueryState error={null} loading />}><CatalogBulkWorkspace key={`${requestContext?.tenantSubdomain}:${session?.user.id}:${copyId ?? 'new'}`} single source={copyQuery.data} onClose={() => navigate(productPath(null, searchParams))} onReload={async () => { await Promise.all([query.reload(), familiesQuery.reload()]) }} onCreated={id => navigate(productPath(id, searchParams), { replace: true })} /></Suspense>}</>}
          {canManageProducts && !creating && selected && <CatalogAdminPanel creating={creating} onCancelCreate={() => navigate(productPath(null, searchParams))} onCreated={(id) => navigate(productPath(id, searchParams), { replace: true })} onReload={async () => { await Promise.all([query.reload(), familiesQuery.reload()]) }} product={creating ? null : selected} />}
        </section>
      )}
      </>}
    </main>
  )

  function updateParam(key: string, value: string) {
    const next = new URLSearchParams(pendingParams.current)
    if (key !== 'page') next.delete('page')
    if (value || key === 'status') next.set(key, value); else next.delete(key)
    commitParams(next)
  }

  function updateSearch(value: string) {
    const next = new URLSearchParams(pendingParams.current)
    next.delete('page')
    if (value) next.set('q', value)
    else next.delete('q')
    commitParams(next, true)
  }

  function commitParams(next: URLSearchParams, replace = false) {
    // Router navigation can commit after the next input event. Compose that event
    // with the latest requested filters, not the previous rendered URL.
    pendingParams.current = next
    setSearchParams(next, { replace })
  }

  function changeView(nextView: 'products' | 'hierarchy' | 'bulk' | 'families', familyId?: string) {
    const next = new URLSearchParams(pendingParams.current)
    if (nextView !== 'products') next.set('view', nextView)
    else next.delete('view')
    if (nextView === 'families' && familyId) next.set('family', familyId)
    else next.delete('family')
    next.delete('page')
    pendingParams.current = next
    navigate(productPath(null, next))
  }
}

function productPath(productId: string | null, searchParams: URLSearchParams) {
  const path = productId ? `/admin/products/${productId}` : '/admin/products'
  const next = new URLSearchParams(searchParams)
  if (!productId) ['tab', 'edit', 'variant', 'pack', 'copy'].forEach(key => next.delete(key))
  return next.size ? `${path}?${next}` : path
}

const catalogViews = [
  { value: 'products', label: '제품 목록', description: '검색·수정', icon: '▤' },
  { value: 'hierarchy', label: '제품 구조', description: '규격·포장 확인', icon: '☷' },
  { value: 'bulk', label: '대량 등록', description: '여러 상품 구성', icon: '▦' },
  { value: 'families', label: '제품군 편집', description: '묶음 관리', icon: '◫' },
] as const
