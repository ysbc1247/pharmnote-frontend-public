import { lazy, Suspense, useMemo } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import type { Product, Supplier, UserSummary } from '../api/types'
import { useApiPagedQuery } from '../api/useApiPagedQuery'
import { usePagedApiQuery } from '../api/usePagedApiQuery'
import { useAuth } from '../auth/authContextState'
import { PageHeader } from '../shared/PageHeader'
import { QueryState } from '../shared/QueryState'
import { StatusBadge } from '../shared/StatusBadge'
import { ListPagination } from '../shared/ListPagination'
import '../styles/source-parity.css'
import { formatCurrency, formatDate, formatRegistrationNumber } from '../shared/format'
import { SupplierAdminPanel } from './suppliers/SupplierAdminPanel'

const SupplierBulkWorkspace = lazy(() => import('./suppliers/SupplierBulkWorkspace').then((module) => ({ default: module.SupplierBulkWorkspace })))

export function SuppliersPage() {
  const { hasRole } = useAuth()
  const navigate = useNavigate()
  const { resourceId } = useParams()
  const [searchParams, setSearchParams] = useSearchParams()
  const search = searchParams.get('q') ?? ''
  const status = searchParams.get('status') ?? ''
  const courier = searchParams.get('courier') ?? ''
  const page = Math.max(1, Math.floor(Number(searchParams.get('page')) || 1))
  const view = searchParams.get('view') === 'bulk' ? 'bulk' : 'list'
  const selectedId = resourceId && resourceId !== 'new' ? resourceId : null
  const creating = resourceId === 'new'
  const query = usePagedApiQuery<Supplier>('/api/v1/suppliers')
  const productsQuery = usePagedApiQuery<Product>(hasRole('admin') && (selectedId || creating || view === 'bulk') ? '/api/v1/products' : null)
  const usersQuery = useApiPagedQuery<UserSummary>(hasRole('admin') && (selectedId || creating) ? '/api/v1/users?size=100' : null)
  const suppliers = useMemo(() => {
    const normalized = search.trim().toLowerCase()
    return (query.data ?? []).filter(supplier => (!status || supplier.status === status) && (!courier || supplier.courierDirectEnabled === (courier === 'on')) && (!normalized || [supplier.name, supplier.code, supplier.contactName, supplier.businessRegistrationNumber, formatRegistrationNumber(supplier.businessRegistrationNumber), supplier.phone, supplier.email].some(value => value?.toLowerCase().includes(normalized))))
  }, [query.data, search, status, courier])
  const selected = (query.data ?? []).find((supplier) => supplier.id === selectedId)
    ?? null
  const pages = Math.max(1, Math.ceil(suppliers.length / 5))
  const currentPage = Math.min(page, pages)
  const rows = suppliers.slice((currentPage - 1) * 5, currentPage * 5)
  const filtered = Boolean(search || status || courier)
  const detailOpen = Boolean(selected || creating)

  return (
    <main className="page">
      <PageHeader
        eyebrow="매입처"
        title="매입처 관리"
        description="매입처별 취급 상품과 현재 적용되는 매입 가격을 관리합니다."
        actions={<div className="page-action-group">{hasRole("admin") && <button className="secondary-button" onClick={() => navigate("/admin/suppliers/payables")} type="button">매입채무·수금내역</button>}{hasRole('admin') && <button className="secondary-button" onClick={() => navigate('/admin/suppliers/new')} type="button">매입처 1개 등록</button>}{hasRole('admin') && <button className="primary-button" onClick={() => changeView('bulk')} type="button">매입처 대량 등록</button>}</div>}
      />
      {hasRole('admin') && <div className="catalog-view-tabs" role="tablist" aria-label="매입처 관리 보기"><button aria-selected={view === 'list'} className={view === 'list' ? 'active' : ''} onClick={() => changeView('list')} role="tab" type="button">매입처 목록</button><button aria-selected={view === 'bulk'} className={view === 'bulk' ? 'active' : ''} onClick={() => changeView('bulk')} role="tab" type="button">대량 등록</button></div>}
      {view === 'bulk' && hasRole('admin') ? <Suspense fallback={<QueryState error={null} loading />}><SupplierBulkWorkspace onClose={() => changeView('list')} onReload={query.reload} products={productsQuery.data ?? []} /></Suspense> : <>
      {!detailOpen && <section className="source-list-filters" aria-label="매입처 목록 필터"><input aria-label="매입처 검색" onChange={event => updateSearch(event.target.value)} placeholder="매입처명, 코드, 사업자등록번호 검색" type="search" value={search} /><select aria-label="매입처 상태" value={status} onChange={event => updateParam('status', event.target.value)}><option value="">전체 상태</option><option value="active">사용 중</option><option value="inactive">사용 중지</option></select><select aria-label="매입처 직배송" value={courier} onChange={event => updateParam('courier', event.target.value)}><option value="">직배송 전체</option><option value="on">직배송 가능</option><option value="off">직배송 불가</option></select><button className="secondary-button" onClick={() => { const next = new URLSearchParams(searchParams); ['q', 'status', 'courier', 'page'].forEach(key => next.delete(key)); setSearchParams(next) }} type="button">필터 초기화</button></section>}
      <QueryState
        correlationId={query.correlationId}
        empty={!detailOpen && !query.loading && !query.error && suppliers.length === 0}
        emptyTitle={filtered ? '검색 결과가 없습니다.' : '등록된 매입처가 없습니다.'}
        error={query.error ?? productsQuery.error ?? usersQuery.error}
        loading={query.loading || productsQuery.loading || usersQuery.loading}
        onRetry={() => void Promise.all([query.reload(), productsQuery.reload(), usersQuery.reload()])}
        variant={filtered ? 'no-results' : 'default'}
      />
      {!detailOpen && !query.loading && !query.error && suppliers.length > 0 && <section className="panel table-panel source-list-table supplier-source-list"><div className="source-list-scroll"><table aria-label="매입처 목록"><thead><tr><th>매입처 코드</th><th>매입처명</th><th>사업자등록번호</th><th>대표 담당자</th><th>직배송</th><th>취급 제품</th><th>상태</th><th><span className="sr-only">상세</span></th></tr></thead><tbody>{rows.map(supplier => <tr key={supplier.id}><td>{supplier.code}</td><td className="source-list-name"><button className="source-list-link" onClick={() => openSupplier(supplier.id)} type="button">{supplier.name}</button></td><td>{formatRegistrationNumber(supplier.businessRegistrationNumber) || '미등록'}</td><td>{supplier.contactName ?? '미등록'}</td><td><span className={supplier.courierDirectEnabled ? 'source-list-ready' : 'source-list-neutral'}>{supplier.courierDirectEnabled ? '가능' : '불가'}</span></td><td>{(supplier.productMappings ?? []).filter(mapping => mapping.status === 'active').length} / {supplier.productMappings?.length ?? 0}</td><td><StatusBadge status={supplier.status} /></td><td><button aria-label={`${supplier.name} 상세`} className="secondary-button" onClick={() => openSupplier(supplier.id)} type="button">상세</button></td></tr>)}</tbody></table></div><ListPagination label="매입처 목록 페이지" count={suppliers.length} page={currentPage} pageSize={5} onChange={value => updateParam('page', String(value))} /></section>}
      {detailOpen && <><button className="secondary-button source-list-back" onClick={() => openSupplier(null)} type="button">← 매입처 목록</button>
        <section className="supplier-source-detail">
          {selected && <div className="panel detail-panel">
            <div className="detail-title">
              <div>
                <p className="eyebrow">매입처 상세</p>
                <h2>{selected.name}</h2>
                <p>{selected.email ?? selected.phone ?? '연락처 미등록'}</p>
                <div className="supplier-capabilities"><span className={selected.courierDirectEnabled ? 'enabled' : ''}>{selected.courierDirectEnabled ? '매입처 직송 가능' : '직송 미사용'}</span>{selected.notes && <span>운영 메모 있음</span>}</div>
              </div>
              <StatusBadge status={selected.status} />
            </div>
            <div className="supplier-products">
              {(selected.productMappings ?? []).length === 0 && (
                <QueryState
                  empty
                  emptyDescription="관리자가 매입처 취급 상품을 연결하면 여기에 표시됩니다."
                  emptyTitle="연결된 상품이 없습니다."
                  error={null}
                  loading={false}
                />
              )}
              {(selected.productMappings ?? []).map((mapping) => {
                const price = mapping.prices?.[0]
                return (
                  <article key={mapping.id}>
                    <div>
                      <span>{mapping.supplierProductCode ?? '매입처 코드 없음'}</span>
                      <h3>{mapping.supplierProductName ?? '상품명 미등록'}</h3>
                      {mapping.courierDirectEnabled && <small className="courier-flag">이 상품 직송 가능</small>}
                    </div>
                    <div className="price-cell">
                      {price ? (
                        <>
                          <strong>{formatCurrency(price.purchaseBaseUnitPrice)}</strong>
                          <small>최소 재고단위당</small>
                          <small>{formatDate(price.effectiveFrom)}부터</small>
                        </>
                      ) : (
                        <span>가격 비공개 또는 미등록</span>
                      )}
                    </div>
                  </article>
                )
              })}
            </div>
          </div>}
          {hasRole('admin') && <SupplierAdminPanel creating={creating} onCancelCreate={() => navigate('/admin/suppliers')} onCreated={(id) => navigate(`/admin/suppliers/${id}`, { replace: true })} onReload={query.reload} productError={productsQuery.error} productLoading={productsQuery.loading} products={productsQuery.data ?? []} supplier={creating ? null : selected ?? null} users={usersQuery.data ?? []} />}
        </section>
      </>}
      </>}
    </main>
  )

  function openSupplier(id: string | null) { navigate(`/admin/suppliers${id ? `/${id}` : ''}?${searchParams}`) }

  function updateParam(key: string, value: string) {
    const next = new URLSearchParams(searchParams)
    if (key !== 'page') next.delete('page')
    if (value) next.set(key, value); else next.delete(key)
    setSearchParams(next)
  }

  function updateSearch(value: string) {
    const next = new URLSearchParams(searchParams)
    next.delete('page')
    if (value) next.set('q', value)
    else next.delete('q')
    setSearchParams(next)
  }

  function changeView(nextView: 'list' | 'bulk') {
    const next = new URLSearchParams(searchParams)
    if (nextView === 'bulk') next.set('view', 'bulk')
    else next.delete('view')
    next.delete('page')
    navigate(`/admin/suppliers?${next}`)
  }
}
