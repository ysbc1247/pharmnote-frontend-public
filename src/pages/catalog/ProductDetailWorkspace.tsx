import { useEffect, useMemo, useState } from 'react'
import { AuditHistoryPanel } from '../../shared/AuditHistoryPanel'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api, ApiError } from '../../api/client'
import type { ChangeCatalogStatusRequest, ProductActivationPreviewResponse, ProductResponse } from '../../api/generated'
import type { Product, ProductFamily, ProductPrice, ProductVariant, Supplier } from '../../api/types'
import { useApiQuery } from '../../api/useApiQuery'
import { usePagedApiQuery } from '../../api/usePagedApiQuery'
import { useAuth } from '../../auth/authContextState'
import { AuditActionDialog } from '../../shared/AuditActionDialog'
import { QueryState } from '../../shared/QueryState'
import { StatusBadge } from '../../shared/StatusBadge'
import { formatNumber } from '../../shared/format'
import { ListPagination } from '../../shared/ListPagination'
import { CatalogAdminPanel } from './CatalogAdminPanel'
import { useCatalogOperation } from './useCatalogOperation'
import { useCatalogDeletion } from './useCatalogDeletion'
import { CatalogDeletionAction, CatalogDeletionDialog, CatalogDeletionFeedback } from './CatalogDeletionControls'
import '../../styles/product-detail.css'

const tabs = [
  ['product', '기본 정보'], ['variant', '종류/사이즈'], ['pack', '포장단위'],
  ['price', '판매가격'], ['supplier', '매입처 연결'], ['system', '시스템 정보'], ['history', '변경 이력'],
] as const
type DetailTab = typeof tabs[number][0]

export function ProductDetailWorkspace({ product, onReload, onBack, canManage }: {
  canManage: boolean
  product: Product & Pick<ProductResponse, 'createdAt'>
  onReload: () => Promise<void>
  onBack: () => void
}) {
  const { session, requestContext } = useAuth()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const requested = params.get('tab')
  const visibleTabs = canManage ? tabs : tabs.filter(([id]) => !['supplier', 'system', 'history'].includes(id))
  const tab = visibleTabs.some(([id]) => id === requested) ? requested as DetailTab : 'product'
  const editing = canManage && params.get('edit') === 'true' && !['system', 'history'].includes(tab)
  const pricesQuery = useApiQuery<ProductPrice[]>(`/api/v1/products/${product.id}/prices`)
  const familyQuery = useApiQuery<ProductFamily>(product.productFamilyId ? `/api/v1/product-families/${product.productFamilyId}` : null)
  const suppliersQuery = usePagedApiQuery<Supplier>(tab === 'supplier' ? '/api/v1/suppliers' : null)
  const readyQuery = useApiQuery<ProductActivationPreviewResponse>(canManage ? `/api/v1/products/${product.id}/activation/preview?status=active` : null)
  const businessDate = new Intl.DateTimeFormat('en-CA', { timeZone: session?.tenant.timezone ?? 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  const periods = useMemo(() => groupPeriods(pricesQuery.data ?? []), [pricesQuery.data])
  const current = periods.find(item => item.active && item.from <= businessDate && (!item.to || item.to >= businessDate))
  const connected = (suppliersQuery.data ?? []).flatMap(supplier => supplier.productMappings.filter(mapping => mapping.productId === product.id).map(mapping => ({ supplier, mapping })))
  const [variantStatusTarget, setVariantStatusTarget] = useState<ProductVariant | null>(null)
  const [statusPreview, setStatusPreview] = useState<ProductActivationPreviewResponse | null>(null)
  const [statusError, setStatusError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [variantPage, setVariantPage] = useState(1)
  const pageSize = 25
  const currentPage = Math.min(variantPage, Math.max(1, Math.ceil(product.variants.length / pageSize)))
  const visibleVariants = product.variants.slice((currentPage - 1) * pageSize, currentPage * pageSize)
  const deletion = useCatalogDeletion({ productId: product.id, enabled: canManage && !editing,
    variantIds: tab === 'variant' ? visibleVariants.map(variant => variant.id) : [], scope: tab,
    revision: JSON.stringify(product),
    onDeleted: async target => { if (target.targetType === 'product') onBack(); else await reload(false) },
  })
  const operation = useCatalogOperation(`${requestContext?.tenantSubdomain}:${session?.user.id}:${product.id}:${tab}`)
  useEffect(() => { setBusy(false); setStatusError(null); setStatusPreview(null); setVariantStatusTarget(null) }, [product.id, tab, canManage])
  useEffect(() => { setVariantPage(1) }, [product.id])

  function changeTab(nextTab: DetailTab) {
    if (deletion.isLocked()) return
    const next = new URLSearchParams(params)
    next.set('tab', nextTab)
    ;['edit', 'variant', 'pack'].forEach(key => next.delete(key))
    setParams(next)
  }
  function edit(nextTab: DetailTab, variant?: string, pack?: string) {
    if (!canManage || deletion.isLocked()) return
    const next = new URLSearchParams(params)
    next.set('tab', nextTab); next.set('edit', 'true')
    if (variant) next.set('variant', variant); else next.delete('variant')
    if (pack) next.set('pack', pack); else next.delete('pack')
    setParams(next)
  }
  function closeEditor() {
    const next = new URLSearchParams(params)
    ;['edit', 'variant', 'pack'].forEach(key => next.delete(key))
    setParams(next)
  }
  async function reloadDeletedVariant() {
    await Promise.all([pricesQuery.reload(), readyQuery.reload(), suppliersQuery.reload()])
    await onReload()
  }
  async function reload(refreshDeletion = true) { await Promise.all([onReload(), pricesQuery.reload(), readyQuery.reload(), suppliersQuery.reload(), ...(refreshDeletion ? [deletion.refresh()] : [])]) }
  async function previewStatus() {
    if (!canManage || !requestContext || deletion.isLocked()) return
    const task = operation.begin(); if (!task) return
    setBusy(true); setStatusError(null)
    try {
      const nextStatus = product.status === 'active' ? 'inactive' : 'active'
      const result = await api.get<ProductActivationPreviewResponse>(`/api/v1/products/${product.id}/activation/preview?status=${nextStatus}`, requestContext)
      if (task.isCurrent()) setStatusPreview(result.data)
    } catch (error) { if (task.isCurrent()) setStatusError(actionError(error, '제품 상태 변경 영향을 불러오지 못했습니다.')) }
    finally { task.finish(); if (task.isCurrent()) setBusy(false) }
  }
  async function confirmStatus(changeReason: string) {
    if (!canManage || !requestContext || !statusPreview?.requestedStatus || deletion.isLocked()) return
    const task = operation.begin(); if (!task) return
    setBusy(true); setStatusError(null)
    try {
      await api.put<Product, ChangeCatalogStatusRequest>(`/api/v1/products/${product.id}/activation`, requestContext, { status: statusPreview.requestedStatus, versionToken: product.versionToken, changeReason })
      if (!task.isCurrent()) return
      setStatusPreview(null)
      await reload()
    } catch (error) { if (task.isCurrent()) setStatusError(actionError(error, '제품 상태를 변경하지 못했습니다.')) }
    finally { task.finish(); if (task.isCurrent()) setBusy(false) }
  }

  async function confirmVariantStatus(changeReason: string) {
    if (!canManage || !requestContext || !variantStatusTarget || deletion.isLocked()) return
    const task = operation.begin(); if (!task) return
    setBusy(true); setStatusError(null)
    try {
      await api.put<ProductVariant, ChangeCatalogStatusRequest>(`/api/v1/products/${product.id}/variants/${variantStatusTarget.id}/status`, requestContext, {
        status: variantStatusTarget.status === 'active' ? 'inactive' : 'active',
        versionToken: variantStatusTarget.versionToken,
        changeReason,
      })
      if (!task.isCurrent()) return
      setVariantStatusTarget(null)
      await reload()
    } catch (error) { if (task.isCurrent()) setStatusError(actionError(error, '종류/사이즈 상태를 변경하지 못했습니다. 최신 상태를 확인한 뒤 다시 시도해 주세요.')) }
    finally { task.finish(); if (task.isCurrent()) setBusy(false) }
  }

  return <section className="product-detail-workspace">
    <header className="product-detail-header">
      <nav aria-label="제품 위치">기준정보 관리 <span>/</span> <button disabled={deletion.locked} onClick={() => { if (!deletion.isLocked()) onBack() }} type="button">제품 관리</button> <span>/</span> <span>{product.name}</span></nav>
      <div className="product-detail-title-row"><div><div className="product-detail-title"><h1>{product.name}</h1><StatusBadge status={product.status} /><span className={`product-ready-badge ${product.activationReady ? 'ready' : 'pending'}`}>{product.activationReady ? '활성 준비 완료' : '활성화 조건 확인 필요'}</span></div><p>{product.code ?? '제품 코드 미등록'}</p></div><div className="page-action-group">{canManage && <button className="secondary-button" disabled={busy || deletion.locked} onClick={() => { if (!deletion.isLocked()) navigate(`/admin/products/new?copy=${encodeURIComponent(product.id)}`) }} type="button">제품 복사</button>}{canManage && <button className="secondary-button" disabled={busy || deletion.locked} onClick={() => void previewStatus()} type="button">상태 변경</button>}{canManage && <button className="primary-button" disabled={deletion.locked} onClick={() => edit('product')} type="button">수정</button>}{canManage && <CatalogDeletionAction controller={deletion} disabled={busy || statusPreview !== null || variantStatusTarget !== null} label="제품 삭제" name={product.name} />}</div></div>
      <div aria-label="제품 상세 종류" className="product-detail-tabs" role="tablist">{visibleTabs.map(([id, label]) => <button aria-controls={`product-panel-${id}`} aria-selected={tab === id} id={`product-tab-${id}`} key={id} disabled={deletion.locked} onClick={() => changeTab(id)} role="tab" type="button">{label}{id === 'variant' ? ` (${product.variants.length})` : id === 'price' && pricesQuery.data ? ` (${periods.length})` : id === 'supplier' && suppliersQuery.data ? ` (${connected.length})` : ''}</button>)}</div>
    </header>
    <div className="product-detail-body" role="tabpanel" id={`product-panel-${tab}`} aria-labelledby={`product-tab-${tab}`}>
      {canManage && <CatalogDeletionFeedback controller={deletion} />}
      {statusError && !statusPreview && !variantStatusTarget && <div className="form-error" role="alert">{statusError}</div>}
      {product.hasCurrentDefaultSalePrice === false && <div className="product-detail-price-warning"><strong>현재 유효한 판매가격이 없습니다</strong><p>판매가격을 등록해야 제품을 활성화하거나 거래를 확정할 수 있습니다.</p><button className="secondary-button" onClick={() => changeTab('price')} type="button">판매가격 확인</button></div>}
      {tab === 'product' && <div className="product-detail-basic-grid">
        <section className="product-detail-card"><h2>기본 정보</h2><dl className="product-detail-fields">
          <dt>제품명</dt><dd>{product.name}</dd><dt>판매표시명</dt><dd>{product.productNameAbbr?.trim() || '미등록'}</dd><dt>제품 코드</dt><dd>{product.code ?? '미등록'}</dd><dt>카테고리</dt><dd>{product.categoryName ?? '미지정'}</dd>
          <dt>제품군</dt><dd>{product.productFamilyId ? familyQuery.data?.name ?? (familyQuery.loading ? '불러오는 중…' : '제품군 조회 필요') : '미지정'}</dd>
          <dt>최소 재고관리 단위</dt><dd>{product.baseUnitCode ?? '기록 없음'}<small>생성 후 변경 불가</small></dd><dt>메모</dt><dd>{product.memo || '—'}</dd>
          <dt>현재 가격</dt><dd><span>담당자출고가 {unitPrice(product.dispatchUnitPrice)}</span><strong className="product-detail-current-price">거래처매출가 {product.hasCurrentDefaultSalePrice === false ? '미등록' : unitPrice(product.defaultSalePrice)}</strong><small>권장 소비자가 {unitPrice(product.recommendedRetailPrice)}</small><small>{current ? `${current.from} — ${current.to ?? '종료일 없음'}` : pricesQuery.loading ? '적용 기간을 불러오는 중…' : '유효 기간 확인 필요'}</small></dd>
        </dl><QueryState correlationId={pricesQuery.correlationId ?? familyQuery.correlationId} error={pricesQuery.error ?? familyQuery.error} loading={false} onRetry={() => void Promise.all([pricesQuery.reload(), familyQuery.reload()])} /></section>
        {canManage && <section className="product-detail-card"><h2>활성 준비 체크리스트</h2><p>4개 조건을 모두 충족해야 제품을 활성화할 수 있습니다.</p><QueryState correlationId={readyQuery.correlationId} error={readyQuery.error} loading={readyQuery.loading} onRetry={() => void readyQuery.reload()} />{readyQuery.data && <ul className="product-readiness-list">
          <ReadinessItem good={Boolean(product.name.trim() && product.baseUnitCode?.trim())} title="필수 제품 정보" detail="제품명 · 최소 재고관리 단위" />
          <ReadinessItem good={(readyQuery.data.activeVariantCount ?? 0) > 0} title="활성 종류/사이즈 1개 이상" detail={`활성 ${readyQuery.data.activeVariantCount ?? 0}개 · 전체 ${product.variants.length}개`} />
          <ReadinessItem good={(readyQuery.data.activeVariantCount ?? 0) > 0 && (readyQuery.data.variantIdsMissingBasePackUnit?.length ?? 0) === 0} title="활성 종류/사이즈별 기본 포장단위" detail={(readyQuery.data.variantIdsMissingBasePackUnit?.length ?? 0) > 0 ? `${readyQuery.data.variantIdsMissingBasePackUnit?.length}개 종류/사이즈에 환산 수량 1인 기본 포장단위가 필요합니다.` : '환산 수량 1인 활성 기본 포장단위를 확인합니다.'} />
          <ReadinessItem good={readyQuery.data.hasCurrentDefaultSalePrice === true} title="현재 유효한 판매가격" detail={readyQuery.data.hasCurrentDefaultSalePrice ? `${businessDate}에 적용되는 판매가격이 있습니다.` : '판매가격 탭에서 유효한 가격을 등록하세요.'} />
        </ul>}</section>}
      </div>}
      {tab === 'variant' && <section className="product-detail-card product-detail-table-card"><div className="product-detail-card-heading"><h2>종류/사이즈</h2>{canManage && <button className="primary-button" onClick={() => edit('variant', 'new')} type="button">종류/사이즈 등록</button>}</div><div className="product-detail-table-scroll"><table><thead><tr><th>종류/사이즈</th><th>코드</th><th>사이즈·옵션</th><th>규격</th><th className="numeric">판매 증감</th><th className="numeric">순서</th><th>기본 포장단위</th><th>상태</th>{canManage && <th>관리</th>}</tr></thead><tbody>{visibleVariants.map(variant => <tr key={variant.id}><th scope="row">{variant.displayName}</th><td>{variant.sku ?? variant.variantCode ?? '미등록'}</td><td>{variant.sizeOption || '—'}</td><td>{variant.specificationText ?? '—'}</td><td className="numeric">{formatNumber(variant.salesIncrementQuantity)}</td><td className="numeric">{variant.displayOrder ?? '—'}</td><td>{variant.packUnits.some(pack => pack.conversionQuantity === 1 && pack.status === 'active') ? `${variant.packUnits.filter(pack => pack.conversionQuantity === 1 && pack.status === 'active').map(pack => pack.name).join(', ')} · 1 ${variant.baseUnit}` : <span className="product-ready-badge pending">기본 단위 없음</span>}</td><td><StatusBadge status={variant.status} /></td>{canManage && <td><div className="product-row-actions">{canManage && <button className="secondary-button" onClick={() => edit('pack', variant.id, 'new')} type="button">포장단위 추가</button>}{canManage && <button className="secondary-button" onClick={() => edit('variant', variant.id)} type="button">수정</button>}<button aria-label={`${variant.displayName} 상태 변경`} className="secondary-button" disabled={busy || deletion.locked} onClick={() => { if (deletion.isLocked()) return; setStatusError(null); setVariantStatusTarget(variant) }} type="button">상태</button><CatalogDeletionAction controller={deletion} disabled={busy || statusPreview !== null || variantStatusTarget !== null} variantId={variant.id} name={variant.displayName} /></div></td>}</tr>)}</tbody></table></div>{product.variants.length === 0 && <p className="product-detail-empty">등록된 종류/사이즈가 없습니다. 판매할 규격을 등록하세요.</p>}{product.variants.length > pageSize && <ListPagination count={product.variants.length} page={currentPage} pageSize={pageSize} disabled={deletion.locked} onChange={page => { if (!deletion.isLocked()) setVariantPage(page) }} label="종류/사이즈 페이지" />}</section>}
      {tab === 'pack' && <><p className="product-detail-notice">포장단위는 종류/사이즈별로 관리합니다. 활성 종류/사이즈마다 환산 수량 1인 기본 포장단위가 필요합니다. 추가 단위는 매입 입력 시 수량 환산에 사용하며, 환산 변경은 과거 거래에 영향을 주지 않습니다.</p>{product.variants.map(variant => <section className="product-detail-card product-detail-table-card" key={variant.id}><div className="product-detail-card-heading"><h2>{variant.displayName}</h2>{canManage && <button className="secondary-button" onClick={() => edit('pack', variant.id, 'new')} type="button">포장단위 추가</button>}</div><div className="product-detail-table-scroll"><table><thead><tr><th>단위명</th><th>단위 코드</th><th className="numeric">환산 수량</th><th>매입 사용</th><th>기본 매입단위</th><th className="numeric">순서</th><th>상태</th>{canManage && <th>관리</th>}</tr></thead><tbody>{variant.packUnits.map(pack => <tr key={pack.id}><th scope="row">{pack.name}</th><td>{pack.unitCode ?? '기록 없음'}</td><td className="numeric">{formatNumber(pack.conversionQuantity)} {product.baseUnitCode ?? variant.baseUnit}{pack.conversionQuantity === 1 && <span className="product-ready-badge ready product-base-unit-badge">기본 단위</span>}</td><td>{pack.purchaseEnabled === undefined ? '확인 필요' : pack.purchaseEnabled ? '사용' : '사용 안 함'}</td><td>{pack.defaultPurchase ? '기본' : '—'}</td><td className="numeric">{pack.displayOrder ?? '—'}</td><td><StatusBadge status={pack.status} /></td>{canManage && <td><button className="secondary-button" onClick={() => edit('pack', variant.id, pack.id)} type="button">수정</button></td>}</tr>)}</tbody></table></div>{variant.packUnits.length === 0 && <p className="product-detail-empty">등록된 포장단위가 없습니다.</p>}</section>)}{product.variants.length === 0 && <p className="product-detail-empty">종류/사이즈를 먼저 등록하세요.</p>}</>}
      {tab === 'price' && <section className="product-detail-card product-detail-table-card"><div className="product-detail-card-heading"><h2>판매가격 이력</h2>{canManage && <button className="primary-button" onClick={() => edit('price')} type="button">판매가격 등록</button>}</div><p className="product-detail-notice">담당자출고가·거래처매출가·권장 소비자가를 같은 적용 기간으로 관리합니다. 과거 거래의 가격은 변경하지 않습니다.</p><QueryState correlationId={pricesQuery.correlationId} error={pricesQuery.error} loading={pricesQuery.loading} empty={!pricesQuery.loading && !pricesQuery.error && periods.length === 0} emptyTitle="판매가격 이력이 없습니다." onRetry={() => void pricesQuery.reload()} />{!pricesQuery.loading && !pricesQuery.error && periods.length > 0 && <div className="product-detail-table-scroll"><table><thead><tr><th>상태</th><th>적용 기간</th><th className="numeric">담당자출고가</th><th className="numeric">거래처매출가</th><th className="numeric">권장 소비자가</th>{canManage && <th>변경 사유</th>}{canManage && <th>관리</th>}</tr></thead><tbody>{periods.map(period => { const ended = !period.active || Boolean(period.to && period.to < businessDate); return <tr key={`${period.from}:${period.to}`}><td><span className={`product-price-state ${ended ? 'ended' : period.from > businessDate ? 'future' : 'current'}`}>{ended ? '종료 · 변경 불가' : period.from > businessDate ? '예정 가격' : '현재 가격'}</span></td><th scope="row">{period.from} — {period.to ?? '종료일 없음'}</th><td className="numeric">{unitPrice(period.prices.dispatch)}</td><td className="numeric">{unitPrice(period.prices.default_sale)}</td><td className="numeric">{unitPrice(period.prices.recommended_retail)}</td>{canManage && <td className="product-price-reason">{period.reason || '미등록'}</td>}{canManage && <td>{ended ? <details className="product-price-lock"><summary>수정 불가 이유</summary><p>종료된 가격은 과거 거래와 가격 이력을 보존하기 위해 수정하지 않습니다. 변경할 가격은 새 적용 기간으로 등록해 주세요.</p></details> : '—'}</td>}</tr> })}</tbody></table></div>}</section>}
      {tab === 'supplier' && <section className="product-detail-card product-detail-table-card"><div className="product-detail-card-heading"><h2>매입처 연결</h2>{canManage && <button className="primary-button" onClick={() => edit('supplier')} type="button">매입처 연결 관리</button>}</div><p className="product-detail-notice">매입처 연결과 공급 조건은 매입처 관리에서도 확인·수정할 수 있습니다. 매입단가는 관리자와 제품관리 권한이 있는 담당자에게 표시됩니다.</p><QueryState correlationId={suppliersQuery.correlationId} error={suppliersQuery.error} loading={suppliersQuery.loading} empty={!suppliersQuery.loading && !suppliersQuery.error && connected.length === 0} emptyTitle="연결된 매입처가 없습니다." onRetry={() => void suppliersQuery.reload()} />{!suppliersQuery.loading && !suppliersQuery.error && connected.length > 0 && <div className="product-detail-table-scroll"><table><thead><tr><th>매입처</th><th>매입처 제품 코드</th><th className="numeric">현재 매입가</th><th>직배송</th><th>상태</th>{canManage && <th>관리</th>}</tr></thead><tbody>{connected.map(({ supplier, mapping }) => { const price = mapping.prices.find(item => item.status === 'active' && item.effectiveFrom <= businessDate && (!item.effectiveTo || item.effectiveTo >= businessDate)); return <tr key={mapping.id}><th scope="row">{supplier.name}<small>{supplier.code}</small></th><td>{mapping.supplierProductCode ?? '미등록'}</td><td className="numeric">{unitPrice(price?.purchaseBaseUnitPrice)}</td><td>{supplier.courierDirectEnabled && mapping.courierDirectEnabled && supplier.status === 'active' && mapping.status === 'active' ? '가능' : '불가'}</td><td><StatusBadge status={mapping.status} /></td><td><Link className="secondary-button" to={`/admin/suppliers/${supplier.id}`}>매입처 열기</Link></td></tr> })}</tbody></table></div>}</section>}
      {tab === 'system' && <section className="product-detail-card"><h2>시스템 정보</h2><p>서버에서 관리하는 읽기 전용 정보입니다.</p><dl className="product-detail-fields"><dt>제품 ID</dt><dd className="product-system-id">{product.id}</dd><dt>소속 회사</dt><dd>{session?.tenant.name ?? '—'}</dd><dt>등록자</dt><dd>{product.createdByUserName ?? '기록 없음'}</dd><dt>등록 일시</dt><dd>{timestamp(product.createdAt, session?.tenant.timezone)}</dd><dt>최종 수정자</dt><dd>{product.updatedByUserName ?? '기록 없음'}</dd><dt>최종 수정 일시</dt><dd>{timestamp(product.updatedAt, session?.tenant.timezone)}</dd></dl></section>}
      {tab === 'history' && <section className="product-detail-card"><h2>변경 이력</h2><AuditHistoryPanel endpoint={`/api/v1/products/${product.id}/audit-events`} productManagementEnabled={canManage} description="제품과 하위 종류/사이즈·포장단위·판매가격의 주요 변경 내역을 확인합니다. 매입처와 제품군의 별도 변경 이력은 포함하지 않습니다." /></section>}
    </div>
    {editing && <CatalogAdminPanel key={`${product.id}:${tab}:${params.get('variant')}:${params.get('pack')}`} creating={false} allowDeletion={canManage} onCancelCreate={closeEditor} onCreated={() => undefined} onReload={reload} onDeleted={reloadDeletedVariant} product={product} />}
    <CatalogDeletionDialog controller={deletion} />
    <AuditActionDialog busy={busy} confirmLabel={variantStatusTarget?.status === 'active' ? '종류/사이즈 사용 중지' : '종류/사이즈 사용 시작'} danger={variantStatusTarget?.status === 'active'} description="상태를 변경하면 신규 거래에서 사용할 수 있는 규격이 달라집니다. 과거 거래 기록은 유지됩니다." error={statusError} onCancel={() => { setVariantStatusTarget(null); setStatusError(null) }} onConfirm={confirmVariantStatus} open={canManage && variantStatusTarget !== null} title={`${variantStatusTarget?.displayName ?? '종류/사이즈'} 상태 변경`}><dl className="impact-summary"><div><dt>현재 상태</dt><dd>{variantStatusTarget?.status === 'active' ? '사용 중' : '사용 중지'}</dd></div><div><dt>변경 상태</dt><dd>{variantStatusTarget?.status === 'active' ? '사용 중지' : '사용 중'}</dd></div></dl></AuditActionDialog>
    <AuditActionDialog busy={busy} confirmDisabled={!statusPreview?.canChange} confirmLabel={statusPreview?.requestedStatus === 'active' ? '제품 활성화' : '제품 비활성화'} danger={statusPreview?.requestedStatus === 'inactive'} description="신규 거래에 미치는 영향과 준비 조건을 확인한 뒤 변경합니다." error={statusError} onCancel={() => setStatusPreview(null)} onConfirm={confirmStatus} open={canManage && statusPreview !== null} title={`${product.name} 상태 변경`}><dl className="impact-summary"><div><dt>현재 상태</dt><dd>{product.status === 'active' ? '사용 중' : '사용 중지'}</dd></div><div><dt>변경 상태</dt><dd>{statusPreview?.requestedStatus === 'active' ? '사용 중' : '사용 중지'}</dd></div>{statusPreview?.blockers?.map(blocker => <div className="full" key={blocker}><dt>차단 사유</dt><dd>{blocker}</dd></div>)}</dl></AuditActionDialog>
  </section>
}

function ReadinessItem({ good, title, detail }: { good: boolean; title: string; detail: string }) {
  return <li><span aria-label={good ? '충족' : '미충족'} className={good ? 'ready' : 'pending'}>{good ? '✓' : '!'}</span><div><strong>{title}</strong><p>{detail}</p></div></li>
}
function unitPrice(value: number | null | undefined) { return value == null ? '미등록' : new Intl.NumberFormat('ko-KR', { style: 'currency', currency: 'KRW', maximumFractionDigits: 4 }).format(value) }
function actionError(error: unknown, fallback: string) { return error instanceof ApiError ? `${error.message}${error.correlationId ? ` (문의 코드: ${error.correlationId})` : ''}` : fallback }
function timestamp(value: string | undefined, timeZone = 'Asia/Seoul') { return value ? new Intl.DateTimeFormat('ko-KR', { timeZone, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)) : '기록 없음' }
function groupPeriods(prices: ProductPrice[]) {
  const result = new Map<string, { from: string; to: string | null; active: boolean; reason: string | null; prices: Record<string, number> }>()
  for (const price of prices) {
    const key = `${price.effectiveFrom}:${price.effectiveTo ?? ''}`
    const period = result.get(key) ?? { from: price.effectiveFrom, to: price.effectiveTo, active: price.status === 'active', reason: price.changeReason ?? null, prices: {} }
    period.prices[price.priceType] = price.unitPrice
    result.set(key, period)
  }
  return [...result.values()].sort((a, b) => b.from.localeCompare(a.from))
}
