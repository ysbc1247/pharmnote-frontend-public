import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Product, ProductFamily, ProductVariant } from '../../api/types'
import { QueryState } from '../../shared/QueryState'
import { StatusBadge } from '../../shared/StatusBadge'
import { formatCurrency, formatNumber } from '../../shared/format'

type EditTarget = { edit: 'variant' | 'pack'; variantId: string; packId?: string }
const SearchHighlight = createContext('')
interface CatalogHierarchyListProps {
  stateKey?: string
  canManage: boolean
  families: ProductFamily[]
  onManageFamily: (familyId: string) => void
  onManageProduct: (productId: string, target?: EditTarget) => void
  products: Product[]
  search: string
  selectedProductId: string | null
  filtered?: boolean
}

interface FamilyBranch {
  family: ProductFamily
  products: Product[]
}

export function CatalogHierarchyList({
  canManage,
  families,
  onManageFamily,
  onManageProduct,
  products,
  search,
  selectedProductId,
  filtered = false,
  stateKey,
}: CatalogHierarchyListProps) {
  const saved = useRef(readHierarchyState(stateKey))
  const [showInactive, setShowInactive] = useState(saved.current?.showInactive ?? false)
  const displayedProducts = useMemo(() => products.map(product => ({ ...product, variants: product.variants.filter(variant => showInactive || variant.status === 'active').map(variant => ({ ...variant, packUnits: variant.packUnits.filter(pack => showInactive || pack.status === 'active') })) })), [products, showInactive])
  const hierarchy = useMemo(() => buildHierarchy(displayedProducts, families, search, filtered), [families, displayedProducts, search, filtered])
  const [collapsedFamilies, setCollapsedFamilies] = useState<Set<string>>(() => new Set(saved.current?.collapsedFamilies ?? []))
  const [expandedProducts, setExpandedProducts] = useState<Set<string>>(() => new Set(saved.current?.expandedProducts ?? (selectedProductId ? [selectedProductId] : [])))
  const [expandedVariants, setExpandedVariants] = useState<Set<string>>(() => new Set(saved.current?.expandedVariants ?? []))
  const [expandedLooseSections, setExpandedLooseSections] = useState<Set<string>>(new Set(saved.current?.expandedLooseSections ?? ['independent', 'unresolved']))

  useEffect(() => {
    if (!stateKey) return
    const persist = () => { try { sessionStorage.setItem(stateKey, JSON.stringify({ showInactive, collapsedFamilies: [...collapsedFamilies], expandedProducts: [...expandedProducts], expandedVariants: [...expandedVariants], expandedLooseSections: [...expandedLooseSections], search, scrollY: window.scrollY })) } catch { /* Storage may be unavailable; live screen state still works. */ } }
    persist(); window.addEventListener('scroll', persist, { passive: true })
    return () => window.removeEventListener('scroll', persist)
  }, [collapsedFamilies, expandedLooseSections, expandedProducts, expandedVariants, search, showInactive, stateKey])
  useEffect(() => {
    const restored = saved.current
    if (restored?.scrollY && restored.search === search) requestAnimationFrame(() => window.scrollTo({ top: restored.scrollY, behavior: 'instant' }))
  }, [])

  useEffect(() => {
    if (!selectedProductId) return
    const selected = products.find((product) => product.id === selectedProductId)
    setExpandedProducts((current) => withValue(current, selectedProductId))
    if (selected?.productFamilyId) setCollapsedFamilies((current) => withoutValue(current, selected.productFamilyId!))
  }, [products, selectedProductId])

  useEffect(() => {
    if (!search.trim()) return
    if (saved.current?.search === search) { saved.current = null; return }
    setCollapsedFamilies(new Set())
    setExpandedLooseSections(new Set(['independent', 'unresolved']))
    setExpandedProducts(new Set(hierarchy.visibleProducts.map((product) => product.id)))
    setExpandedVariants(new Set(hierarchy.visibleProducts.flatMap(product => product.variants.filter(variant => matches([variant.displayName, variant.specificationText, variant.sku, ...variant.packUnits.map(pack => pack.name)].filter(Boolean).join(' '), search.trim().toLowerCase())).map(variant => variant.id))))
  }, [hierarchy.visibleProducts, search])

  if (hierarchy.familyBranches.length === 0 && hierarchy.independentProducts.length === 0 && hierarchy.unresolvedProducts.length === 0) {
    return <QueryState empty emptyDescription={search || filtered ? '검색어나 판매 준비 조건을 바꾸어 다시 확인해 보세요.' : '상품을 등록하면 제품군부터 포장까지 이곳에 표시됩니다.'} emptyTitle={search || filtered ? '일치하는 상품 구조가 없습니다.' : '등록된 상품이 없습니다.'} loading={false} error={null} variant={search || filtered ? 'no-results' : 'default'} />
  }

  const expandAll = () => {
    setCollapsedFamilies(new Set())
    setExpandedLooseSections(new Set(['independent', 'unresolved']))
    setExpandedProducts(new Set(hierarchy.visibleProducts.map((product) => product.id)))
    setExpandedVariants(new Set(hierarchy.visibleProducts.flatMap((product) => product.variants.map((variant) => variant.id))))
  }

  const collapseAll = () => {
    setCollapsedFamilies(new Set(hierarchy.familyBranches.map(({ family }) => family.id)))
    setExpandedLooseSections(new Set())
    setExpandedProducts(new Set())
    setExpandedVariants(new Set())
  }

  return <SearchHighlight.Provider value={search}><section aria-label="상품 계층 목록" className="catalog-hierarchy">
    <header className="catalog-hierarchy-toolbar">
      <div>
        <p className="eyebrow">구조형 상품 목록</p>
        <h2>등록한 구조 그대로 확인하세요</h2>
        <p>제품군을 열어 상품을, 상품을 열어 판매 규격과 매입 포장을 확인합니다.</p>
      </div>
      <div className="catalog-hierarchy-controls">
        <label><input checked={showInactive} onChange={event => setShowInactive(event.target.checked)} type="checkbox" />사용 중지 종류/사이즈·포장 포함</label>
        <button className="secondary-button" type="button" onClick={() => { setCollapsedFamilies(new Set()); setExpandedLooseSections(new Set(['independent', 'unresolved'])); setExpandedProducts(new Set()); setExpandedVariants(new Set()) }}>제품까지</button>
        <button className="secondary-button" type="button" onClick={() => { setCollapsedFamilies(new Set()); setExpandedLooseSections(new Set(['independent', 'unresolved'])); setExpandedProducts(new Set(hierarchy.visibleProducts.map(product => product.id))); setExpandedVariants(new Set()) }}>종류/사이즈까지</button>
        <button className="secondary-button" onClick={collapseAll} type="button">모두 접기</button>
        <button className="secondary-button" onClick={expandAll} type="button">모두 펼치기</button>
      </div>
    </header>

    <div aria-label="상품 구조 요약" className="catalog-hierarchy-summary">
      <HierarchySummary accent="family" count={hierarchy.familyBranches.length} label="제품군" />
      <span aria-hidden="true">›</span>
      <HierarchySummary accent="product" count={hierarchy.counts.products} label="상품" />
      <span aria-hidden="true">›</span>
      <HierarchySummary accent="variant" count={hierarchy.counts.variants} label="종류/사이즈" />
      <span aria-hidden="true">›</span>
      <HierarchySummary accent="pack" count={hierarchy.counts.packs} label="포장" />
    </div>

    <div className="catalog-hierarchy-branches">
      {hierarchy.familyBranches.map(({ family, products: familyProducts }) => {
        const expanded = !collapsedFamilies.has(family.id)
        const regionId = `catalog-family-${family.id}`
        return <article className="catalog-family-branch" data-level="family" key={family.id}>
          <div className="catalog-hierarchy-row catalog-family-row">
            <HierarchyToggle expanded={expanded} label={`${family.name} 제품`} onToggle={() => setCollapsedFamilies((current) => toggleCollapsed(current, family.id))} regionId={regionId} />
            <LevelBadge label="제품군" />
            <RowIdentity code={family.familyCode ?? '제품군 코드 없음'} name={family.name} />
            <RowMetrics><RowMetric label="분류" value={family.categoryName ?? '미지정'} /><RowMetric label="구성" value={`상품 ${formatNumber(familyProducts.length)}개`} /></RowMetrics>
            <StatusBadge status={family.active ? 'active' : 'inactive'} />
            {canManage && <button className="catalog-row-action" onClick={() => onManageFamily(family.id)} type="button">제품군 편집</button>}
          </div>
          <div className="catalog-family-children" hidden={!expanded} id={regionId}>
            {familyProducts.length > 0 ? familyProducts.map((product) => <ProductBranch canManage={canManage} expandedProducts={expandedProducts} expandedVariants={expandedVariants} key={product.id} onManageProduct={onManageProduct} onToggleProduct={(id) => setExpandedProducts((current) => toggleExpanded(current, id))} onToggleVariant={(id) => setExpandedVariants((current) => toggleExpanded(current, id))} product={product} selectedProductId={selectedProductId} />) : <EmptyBranchRow text="이 제품군에 연결된 상품이 없습니다." />}
          </div>
        </article>
      })}

      {hierarchy.independentProducts.length > 0 && <ProductSection canManage={canManage} description="제품군 없이 독립적으로 운영하는 상품" expanded={expandedLooseSections.has('independent')} expandedProducts={expandedProducts} expandedVariants={expandedVariants} id="independent" label="독립 상품" onManageProduct={onManageProduct} onToggle={() => setExpandedLooseSections((current) => toggleExpanded(current, 'independent'))} onToggleProduct={(id) => setExpandedProducts((current) => toggleExpanded(current, id))} onToggleVariant={(id) => setExpandedVariants((current) => toggleExpanded(current, id))} products={hierarchy.independentProducts} selectedProductId={selectedProductId} />}

      {hierarchy.unresolvedProducts.length > 0 && <ProductSection canManage={canManage} description="연결된 제품군 정보를 확인할 수 없는 상품" expanded={expandedLooseSections.has('unresolved')} expandedProducts={expandedProducts} expandedVariants={expandedVariants} id="unresolved" label="연결 확인 필요" onManageProduct={onManageProduct} onToggle={() => setExpandedLooseSections((current) => toggleExpanded(current, 'unresolved'))} onToggleProduct={(id) => setExpandedProducts((current) => toggleExpanded(current, id))} onToggleVariant={(id) => setExpandedVariants((current) => toggleExpanded(current, id))} products={hierarchy.unresolvedProducts} selectedProductId={selectedProductId} />}
    </div>
  </section></SearchHighlight.Provider>
}

function ProductSection({ canManage, description, expanded, expandedProducts, expandedVariants, id, label, onManageProduct, onToggle, onToggleProduct, onToggleVariant, products, selectedProductId }: {
  canManage: boolean
  description: string
  expanded: boolean
  expandedProducts: Set<string>
  expandedVariants: Set<string>
  id: string
  label: string
  onManageProduct: (productId: string, target?: EditTarget) => void
  onToggle: () => void
  onToggleProduct: (id: string) => void
  onToggleVariant: (id: string) => void
  products: Product[]
  selectedProductId: string | null
}) {
  const regionId = `catalog-section-${id}`
  return <article className="catalog-family-branch catalog-independent-branch" data-level="family">
    <div className="catalog-hierarchy-row catalog-family-row">
      <HierarchyToggle expanded={expanded} label={label} onToggle={onToggle} regionId={regionId} />
      <LevelBadge label="제품군 없음" />
      <RowIdentity code={description} name={label} />
      <RowMetrics><RowMetric label="구성" value={`상품 ${formatNumber(products.length)}개`} /></RowMetrics>
    </div>
    <div className="catalog-family-children" hidden={!expanded} id={regionId}>{products.map((product) => <ProductBranch canManage={canManage} expandedProducts={expandedProducts} expandedVariants={expandedVariants} key={product.id} onManageProduct={onManageProduct} onToggleProduct={onToggleProduct} onToggleVariant={onToggleVariant} product={product} selectedProductId={selectedProductId} />)}</div>
  </article>
}

function ProductBranch({ canManage, expandedProducts, expandedVariants, onManageProduct, onToggleProduct, onToggleVariant, product, selectedProductId }: {
  canManage: boolean
  expandedProducts: Set<string>
  expandedVariants: Set<string>
  onManageProduct: (productId: string, target?: EditTarget) => void
  onToggleProduct: (id: string) => void
  onToggleVariant: (id: string) => void
  product: Product
  selectedProductId: string | null
}) {
  const expanded = expandedProducts.has(product.id)
  const regionId = `catalog-product-${product.id}`
  return <section className={`catalog-product-branch${selectedProductId === product.id ? ' selected' : ''}`} data-level="product">
    <div className="catalog-hierarchy-row catalog-product-row">
      <HierarchyToggle disabled={product.variants.length === 0} expanded={expanded} label={`${product.name} 규격`} onToggle={() => onToggleProduct(product.id)} regionId={regionId} />
      <LevelBadge label="상품" />
      <RowIdentity code={product.code ?? '상품 코드 없음'} name={product.name} note={product.productNameAbbr ? `판매표시명: ${product.productNameAbbr}` : undefined} />
      <RowMetrics><RowMetric label="거래처매출가" value={formatCurrency(product.defaultSalePrice)} /><RowMetric label="구성" value={`종류/사이즈 ${formatNumber(product.variants.length)}개`} /></RowMetrics>
      <StatusBadge status={product.status} />
      {canManage && <button className="catalog-row-action" onClick={() => onManageProduct(product.id)} type="button">기준정보 관리</button>}
    </div>
    <div className="catalog-product-children" hidden={!expanded} id={regionId}>{product.variants.length > 0 ? product.variants.map((variant) => <VariantBranch canManage={canManage} onManage={(target) => onManageProduct(product.id, target)} expanded={expandedVariants.has(variant.id)} key={variant.id} onToggle={() => onToggleVariant(variant.id)} variant={variant} />) : <EmptyBranchRow text="등록된 판매 규격이 없습니다." />}</div>
  </section>
}

function VariantBranch({ canManage, onManage, expanded, onToggle, variant }: { canManage: boolean; onManage: (target: EditTarget) => void; expanded: boolean; onToggle: () => void; variant: ProductVariant }) {
  const regionId = `catalog-variant-${variant.id}`
  return <section className="catalog-variant-branch" data-level="variant">
    <div className="catalog-hierarchy-row catalog-variant-row">
      <HierarchyToggle disabled={variant.packUnits.length === 0} expanded={expanded} label={`${variant.displayName} 포장`} onToggle={onToggle} regionId={regionId} />
      <LevelBadge label="종류/사이즈" />
      <RowIdentity code={variant.sku ? `SKU ${variant.sku}` : 'SKU 미등록'} name={variant.displayName} note={variant.variantCode && variant.variantCode !== variant.sku ? `종류 코드 ${variant.variantCode}` : undefined} />
      <RowMetrics><RowMetric label="규격 설명" value={variant.specificationText ?? '미등록'} /><RowMetric label="판매 수량 증감" value={`${formatNumber(variant.salesIncrementQuantity)} ${unitLabel(variant.baseUnit)}`} /><RowMetric label="포장단위" value={`${formatNumber(variant.packUnits.length)}종`} /></RowMetrics>
      <StatusBadge status={variant.status} />
      {canManage && <button className="catalog-row-action" type="button" onClick={() => onManage({ edit: 'variant', variantId: variant.id })}>종류/사이즈 수정</button>}
    </div>
    <div className="catalog-variant-children" hidden={!expanded} id={regionId}><table className={`catalog-pack-table${canManage ? " with-management" : ""}`} aria-label={`${variant.displayName} 포장 단위`}><thead><tr><th>포장명</th><th>환산 수량</th><th>기본 매입</th><th>매입 사용</th><th>상태</th>{canManage && <th>관리</th>}</tr></thead><tbody>{variant.packUnits.map(pack => <tr data-level="pack" key={pack.id}><th scope="row"><Highlight value={pack.name} /></th><td>{formatNumber(pack.conversionQuantity)} {unitLabel(variant.baseUnit)}</td><td>{pack.defaultPurchase ? '기본' : '—'}</td><td>{pack.purchaseEnabled === undefined ? '확인 필요' : pack.purchaseEnabled ? '사용' : '사용 안 함'}</td><td><StatusBadge status={pack.status} /></td>{canManage && <td><button type="button" className="catalog-row-action" onClick={() => onManage({ edit: 'pack', variantId: variant.id, packId: pack.id })}>포장 수정</button></td>}</tr>)}</tbody></table>{variant.packUnits.length === 0 && <EmptyBranchRow text="등록된 포장 단위가 없습니다." />}</div>
  </section>
}

function HierarchyToggle({ disabled = false, expanded, label, onToggle, regionId }: { disabled?: boolean; expanded: boolean; label: string; onToggle: () => void; regionId: string }) {
  if (disabled) return <span aria-hidden="true" className="catalog-hierarchy-toggle empty">•</span>
  return <button aria-controls={regionId} aria-expanded={expanded} aria-label={`${label} ${expanded ? '접기' : '펼치기'}`} className="catalog-hierarchy-toggle" onClick={onToggle} type="button"><span aria-hidden="true">⌄</span></button>
}

function LevelBadge({ label }: { label: string }) {
  return <span className="catalog-level-badge"><strong>{label}</strong></span>
}

function RowIdentity({ code, name, note }: { code: string; name: string; note?: string }) {
  return <div className="catalog-row-identity"><strong><Highlight value={name} /></strong><small><Highlight value={`${code}${note ? ` · ${note}` : ''}`} /></small></div>
}

function RowMetric({ label, value }: { label: string; value: string }) {
  return <div className="catalog-row-metric"><small>{label}</small><span><Highlight value={value} /></span></div>
}

function RowMetrics({ children }: { children: ReactNode }) {
  return <div className="catalog-row-metrics">{children}</div>
}

function EmptyBranchRow({ text }: { text: string }) {
  return <p className="catalog-empty-branch">{text}</p>
}

function HierarchySummary({ accent, count, label }: { accent: 'family' | 'product' | 'variant' | 'pack'; count: number; label: string }) {
  return <div className={`catalog-summary-item ${accent}`}><span>{label}</span><strong>{formatNumber(count)}</strong></div>
}

function buildHierarchy(products: Product[], families: ProductFamily[], search: string, filtered: boolean) {
  const normalized = search.trim().toLowerCase()
  const familyIds = new Set(families.map((family) => family.id))
  const familyBranches: FamilyBranch[] = [...families]
    .sort((left, right) => left.displayOrder - right.displayOrder || left.name.localeCompare(right.name, 'ko'))
    .map((family) => {
      const assigned = products.filter((product) => product.productFamilyId === family.id).sort(productOrder)
      const familyMatches = matches(`${family.name} ${family.familyCode ?? ''} ${family.categoryName ?? ''}`, normalized)
      return { family, products: !normalized || familyMatches ? assigned : assigned.filter((product) => productMatches(product, normalized)) }
    })
    .filter(({ products: familyProducts }) => familyProducts.length > 0 || (!normalized && !filtered))
  const independentProducts = products.filter((product) => !product.productFamilyId && productMatches(product, normalized)).sort(productOrder)
  const unresolvedProducts = products.filter((product) => product.productFamilyId && !familyIds.has(product.productFamilyId) && productMatches(product, normalized)).sort(productOrder)
  const visibleProducts = [...familyBranches.flatMap((branch) => branch.products), ...independentProducts, ...unresolvedProducts]
  return {
    familyBranches,
    independentProducts,
    unresolvedProducts,
    visibleProducts,
    counts: {
      products: visibleProducts.length,
      variants: visibleProducts.reduce((count, product) => count + product.variants.length, 0),
      packs: visibleProducts.reduce((count, product) => count + product.variants.reduce((variantCount, variant) => variantCount + variant.packUnits.length, 0), 0),
    },
  }
}

function productMatches(product: Product, normalized: string) {
  if (!normalized) return true
  return matches([
    product.name,
    product.productNameAbbr,
    product.code,
    product.manufacturerName,
    product.categoryName,
    ...product.variants.flatMap((variant) => [variant.displayName, variant.sku, variant.variantCode, variant.variantName, variant.specificationText, variant.barcode, ...variant.packUnits.map((pack) => pack.name)]),
  ].filter(Boolean).join(' '), normalized)
}

function matches(value: string, normalized: string) {
  return !normalized || value.toLowerCase().includes(normalized)
}

function productOrder(left: Product, right: Product) {
  return (left.familyDisplayOrder ?? Number.MAX_SAFE_INTEGER) - (right.familyDisplayOrder ?? Number.MAX_SAFE_INTEGER) || left.name.localeCompare(right.name, 'ko')
}

function toggleCollapsed(current: Set<string>, id: string) {
  return current.has(id) ? withoutValue(current, id) : withValue(current, id)
}

function toggleExpanded(current: Set<string>, id: string) {
  return current.has(id) ? withoutValue(current, id) : withValue(current, id)
}

function withValue(current: Set<string>, value: string) {
  const next = new Set(current)
  next.add(value)
  return next
}

function withoutValue(current: Set<string>, value: string) {
  const next = new Set(current)
  next.delete(value)
  return next
}

function unitLabel(unit: string) {
  if (unit === 'ea' || unit === 'each') return '개'
  if (unit === 'box') return '상자'
  if (unit === 'bottle') return '병'
  return unit
}

function Highlight({ value }: { value: string }) {
  const query = useContext(SearchHighlight).trim()
  if (!query) return <>{value}</>
  const start = value.toLocaleLowerCase('ko-KR').indexOf(query.toLocaleLowerCase('ko-KR'))
  return start < 0 ? <>{value}</> : <>{value.slice(0, start)}<mark>{value.slice(start, start + query.length)}</mark>{value.slice(start + query.length)}</>
}
function readHierarchyState(key?: string): { showInactive: boolean; collapsedFamilies: string[]; expandedProducts: string[]; expandedVariants: string[]; expandedLooseSections: string[]; search: string; scrollY: number } | null {
  if (!key) return null
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? 'null')
    if (!value || typeof value.showInactive !== 'boolean' || typeof value.search !== 'string' || !Number.isFinite(value.scrollY) || !['collapsedFamilies', 'expandedProducts', 'expandedVariants', 'expandedLooseSections'].every(field => Array.isArray(value[field]) && value[field].every((id: unknown) => typeof id === 'string'))) return null
    return value
  } catch { return null }
}
