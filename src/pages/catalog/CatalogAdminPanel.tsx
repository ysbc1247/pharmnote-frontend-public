import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, ApiError } from '../../api/client'
import type {
  ChangeCatalogStatusRequest,
  ChangePackUnitConversionRequest,
  CreatePackUnitRequest,
  CreateProductPricePeriodRequest,
  CreateProductRequest,
  CreateProductVariantRequest,
  CreateSupplierProductPriceRequest,
  CreateSupplierProductRequest,
  PackUnitChangePreviewResponse,
  PreviewPackUnitChangeRequest,
  ProductActivationPreviewResponse,
  UpdatePackUnitRequest,
  ProductPricePeriodResponse,
  UpdateProductRequest,
  UpdateProductVariantRequest,
} from '../../api/generated'
import type { PackUnit, Product, ProductCategory, ProductFamily, ProductPrice, ProductVariant, Supplier, SupplierProductMapping, SupplierProductPrice } from '../../api/types'
import { useApiQuery } from '../../api/useApiQuery'
import { useApiPagedQuery } from '../../api/useApiPagedQuery'
import { usePagedApiQuery } from '../../api/usePagedApiQuery'
import { useAuth } from '../../auth/authContextState'
import { AuditActionDialog } from '../../shared/AuditActionDialog'
import { QueryState } from '../../shared/QueryState'
import { StatusBadge } from '../../shared/StatusBadge'
import { useDialogFocus } from '../../shared/useDialogFocus'
import { formatDate } from '../../shared/format'
import { isWholeWonProposalPrice, WHOLE_WON_PROPOSAL_PRICE_MESSAGE } from '../../shared/proposalPrice'
import { useCatalogOperation } from './useCatalogOperation'
import { useCatalogDeletion } from './useCatalogDeletion'
import { CatalogDeletionAction, CatalogDeletionDialog, CatalogDeletionFeedback } from './CatalogDeletionControls'

type AdminTab = 'product' | 'variant' | 'pack' | 'price' | 'supplier'

interface CatalogAdminPanelProps {
  product: Product | null
  creating: boolean
  onCancelCreate: () => void
  onCreated: (id: string) => void
  onReload: () => Promise<void>
  allowDeletion?: boolean
  onDeleted?: () => Promise<void>
}

export function CatalogAdminPanel({ product, creating, onCancelCreate, onCreated, onReload, onDeleted, allowDeletion = false }: CatalogAdminPanelProps) {
  const { session, requestContext } = useAuth()
  return <CatalogEditorPanel key={`${requestContext?.tenantSubdomain}:${session?.user.id}:${product?.id ?? 'new'}`} product={product} creating={creating} onCancelCreate={onCancelCreate} onCreated={onCreated} onReload={onReload} onDeleted={onDeleted} allowDeletion={allowDeletion} />
}

function CatalogEditorPanel({ product, creating, onCancelCreate, onCreated, onReload, onDeleted, allowDeletion = false }: CatalogAdminPanelProps) {
  const [deletionLocked, setDeletionLocked] = useState(false)
  const deletionLock = useRef<() => boolean>(() => false)
  const reportDeletionLock = useCallback((locked: boolean, currentLock: () => boolean) => {
    deletionLock.current = currentLock
    setDeletionLocked(locked)
    return () => {
      if (deletionLock.current !== currentLock) return
      deletionLock.current = () => false
      setDeletionLocked(false)
    }
  }, [])
  const dismissEditor = () => { if (!deletionLock.current()) onCancelCreate() }
  const dialogFocus = useDialogFocus<HTMLElement>({ onDismiss: dismissEditor })
  const [searchParams, setSearchParams] = useSearchParams()
  const deletionCompletion = useCatalogOperation(searchParams.toString())
  const requestedTab = searchParams.get('tab')
  const tab: AdminTab = !creating && (requestedTab === 'variant' || requestedTab === 'pack' || requestedTab === 'price' || requestedTab === 'supplier') ? requestedTab : 'product'
  const packCount = product?.variants.reduce((sum, variant) => sum + variant.packUnits.length, 0) ?? 0

  return <div className="master-data-dialog-backdrop" role="presentation"><section {...dialogFocus} aria-label={creating ? '새 상품 등록' : `${product?.name ?? '상품'} 기준 정보 관리`} aria-modal="true" className="catalog-admin-panel master-data-dialog" role="dialog">
    <header className="master-data-dialog-header">
      <div className="master-data-dialog-title"><p className="eyebrow">{creating ? '새 상품 등록' : '기준 정보 관리'}</p><h2>{creating ? '상품을 등록합니다' : product?.name}</h2><div className="master-data-product-meta"><span>{product?.code ?? '상품 코드 없음'}</span><span>{product?.categoryName ?? '카테고리 미지정'}</span>{product?.manufacturerName && <span>{product.manufacturerName}</span>}</div>{creating && <p>필수 기준정보와 오늘부터 적용할 최초 판매가를 함께 저장합니다.</p>}</div>
      {!creating && product && <dl className="master-data-summary"><div><dt>기준 판매가</dt><dd>{formatCatalogPrice(product.defaultSalePrice)}</dd></div><div><dt>규격</dt><dd>{product.variants.length}개</dd></div><div><dt>포장</dt><dd>{packCount}개</dd></div><div><dt>상태</dt><dd><StatusBadge status={product.status} /></dd></div></dl>}
      <button aria-label="기준 정보 관리 닫기" className="master-data-dialog-close" disabled={deletionLocked} onClick={dismissEditor} type="button">×</button>
    </header>
    <div className="tab-bar master-data-tab-rail" role="tablist" aria-label="상품 기준정보 종류">
      <Tab disabled={deletionLocked} active={tab === 'product'} description="명칭·분류" index="01" label="기본 정보" onClick={() => changeTab('product')} />
      {!creating && product && <>
        <Tab disabled={deletionLocked} active={tab === 'variant'} description="SKU·판매 단위" index="02" label="규격" onClick={() => changeTab('variant')} />
        <Tab disabled={deletionLocked} active={tab === 'pack'} description="환산·매입 단위" index="03" label="포장" onClick={() => changeTab('pack')} />
        <Tab disabled={deletionLocked} active={tab === 'price'} description="기간·이력" index="04" label="판매 가격" onClick={() => changeTab('price')} />
        <Tab disabled={deletionLocked} active={tab === 'supplier'} description="상품·매입가" index="05" label="매입처 연결" onClick={() => changeTab('supplier')} />
      </>}
    </div>
    <div className="master-data-dialog-body" data-active-tab={tab}>
      {tab === 'product' && <ProductForm creating={creating} onCancelCreate={onCancelCreate} onCreated={onCreated} onReload={onReload} product={product} />}
      {tab === 'variant' && product && <VariantForm onReload={onReload} product={product} allowDeletion={allowDeletion} onDeletionLock={reportDeletionLock} onDeleted={async () => {
        const task = deletionCompletion.begin(); if (!task) return
        try { await (onDeleted ?? onReload)(); if (task.isCurrent()) onCancelCreate() }
        finally { task.finish() }
      }} />}
      {tab === 'pack' && product && <PackUnitForm onReload={onReload} product={product} />}
      {tab === 'price' && product && <ProductPriceForm product={product} />}
      {tab === 'supplier' && product && <ProductSupplierWorkspace product={product} />}
    </div>
  </section></div>

  function changeTab(nextTab: AdminTab) {
    if (deletionLock.current()) return
    const next = new URLSearchParams(searchParams)
    if (nextTab === 'product') next.delete('tab')
    else next.set('tab', nextTab)
    if (!product?.variants.some(variant => variant.id === next.get('variant'))) next.delete('variant')
    next.delete('pack')
    setSearchParams(next)
  }
}

function ProductForm({ product, creating, onCancelCreate, onCreated, onReload }: CatalogAdminPanelProps) {
  const { requestContext } = useAuth()
  const operation = useCatalogOperation(product?.id ?? 'new')
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [baseUnitCode, setBaseUnitCode] = useState('EA')
  const [memo, setMemo] = useState('')
  const [productNameAbbr, setProductNameAbbr] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [productFamilyId, setProductFamilyId] = useState('')
  const [familyDisplayOrder, setFamilyDisplayOrder] = useState('')
  const familiesQuery = useApiPagedQuery<ProductFamily>('/api/v1/product-families?active=true&size=100')
  const categoriesQuery = useApiQuery<ProductCategory[]>('/api/v1/product-categories?active=true')
  const [defaultSalePrice, setDefaultSalePrice] = useState('0')
  const [priceChangeReason, setPriceChangeReason] = useState('')
  const [status, setStatus] = useState('active')
  const [profileChangeReason, setProfileChangeReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [activationPreview, setActivationPreview] = useState<ProductActivationPreviewResponse | null>(null)

  useEffect(() => {
    setCode(product?.code ?? '')
    setName(product?.name ?? '')
    setBaseUnitCode(creating ? 'EA' : product?.baseUnitCode ?? '')
    setMemo(product?.memo ?? '')
    setProductNameAbbr(product?.productNameAbbr ?? '')
    setCategoryId(product?.categoryId ?? '')
    setProductFamilyId(product?.productFamilyId ?? '')
    setFamilyDisplayOrder(product?.familyDisplayOrder == null ? '' : String(product.familyDisplayOrder))
    setDefaultSalePrice(String(product?.defaultSalePrice ?? 0))
    setPriceChangeReason('')
    setStatus(product?.status ?? 'active')
    setProfileChangeReason('')
    setError(null)
    setSaving(false)
    setActivationPreview(null)
  }, [creating, product])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!requestContext || (creating && !baseUnitCode.trim())) return
    if (creating && !isWholeWonProposalPrice(defaultSalePrice)) {
      setError(WHOLE_WON_PROPOSAL_PRICE_MESSAGE)
      return
    }
    const task = operation.begin(); if (!task) return
    setSaving(true)
    setError(null)
    try {
      if (creating) {
        const body: CreateProductRequest & { productFamilyId: string | null; familyDisplayOrder: number | null } = {
          code: code.trim() || null,
          name: name.trim(),
          baseUnitCode: baseUnitCode.trim(),
          memo: memo.trim() || null,
          productNameAbbr: productNameAbbr.trim() || null,
          categoryId,
          productFamilyId: productFamilyId || null,
          familyDisplayOrder: productFamilyId ? Number(familyDisplayOrder) : null,
          defaultSalePrice: Number(defaultSalePrice),
          priceChangeReason: priceChangeReason.trim(),
        }
        const response = await api.post<Product, CreateProductRequest>('/api/v1/products', requestContext, body)
        if (!task.isCurrent()) return
        onCreated(response.data.id)
      } else if (product) {
        const body: UpdateProductRequest & { productFamilyId: string | null; familyDisplayOrder: number | null } = {
          code: code.trim() || null,
          name: name.trim(),
          memo: memo.trim(),
          productNameAbbr: productNameAbbr.trim() || null,
          manufacturerName: product.manufacturerName,
          categoryId,
          productFamilyId: productFamilyId || null,
          familyDisplayOrder: productFamilyId ? Number(familyDisplayOrder) : null,
          taxType: product.taxType,
          status: product.status,
          versionToken: product.versionToken,
          changeReason: profileChangeReason.trim(),
        }
        await api.put<Product, UpdateProductRequest>(`/api/v1/products/${product.id}`, requestContext, body)
        if (!task.isCurrent()) return
        await onReload()
      }
    } catch (caught) {
      if (!task.isCurrent()) return
      setError(message(caught, '상품 정보를 저장하지 못했습니다.'))
    } finally {
      task.finish(); if (task.isCurrent()) setSaving(false)
    }
  }

  const previewActivation = async () => {
    if (!requestContext || !product || status === product.status) return
    const task = operation.begin(); if (!task) return
    setSaving(true)
    setError(null)
    try {
      const response = await api.get<ProductActivationPreviewResponse>(`/api/v1/products/${product.id}/activation/preview?status=${encodeURIComponent(status)}`, requestContext)
      if (!task.isCurrent()) return
      setActivationPreview(response.data)
    } catch (caught) {
      if (!task.isCurrent()) return
      setError(message(caught, '상품 상태 변경 영향을 확인하지 못했습니다.'))
    } finally { task.finish(); if (task.isCurrent()) setSaving(false) }
  }

  const confirmActivation = async (changeReason: string) => {
    if (!requestContext || !product) return
    const task = operation.begin(); if (!task) return
    setSaving(true)
    setError(null)
    try {
      const body: ChangeCatalogStatusRequest = { status, changeReason, versionToken: product.versionToken }
      await api.put<Product, ChangeCatalogStatusRequest>(`/api/v1/products/${product.id}/activation`, requestContext, body)
      if (!task.isCurrent()) return
      setActivationPreview(null)
      await onReload()
    } catch (caught) {
      if (!task.isCurrent()) return
      setError(message(caught, '상품 상태를 변경하지 못했습니다.'))
    } finally { task.finish(); if (task.isCurrent()) setSaving(false) }
  }

  return <>
    <div className="master-tab-page master-tab-basic">
      <MasterTabIntro
        description={creating ? '제품과 최초 판매가를 등록한 뒤 규격과 기본 포장단위 등 활성 준비 조건을 확인합니다.' : '상품의 공통 식별 정보와 분류, 사용 상태를 관리합니다.'}
        eyebrow="상품 기본 정보"
        title={creating ? '새 상품 등록' : '상품 정보 변경'}
      />
      <form className="panel compact-form master-data-form" onSubmit={submit}>
        <MasterSection description="상품명과 코드, 분류를 입력해 주세요." title="상품 식별">
          <label className="product-name-field">제품명<input maxLength={160} required value={name} onChange={(event) => setName(event.target.value)} /></label>
          <div className="form-row"><label>제품 코드<input value={code} readOnly /></label><label>카테고리<select required value={categoryId} onChange={(event) => setCategoryId(event.target.value)}><option value="">카테고리 선택</option>{[...(categoriesQuery.data ?? [])].sort((a, b) => a.name.localeCompare(b.name, 'ko-KR')).map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label></div>
          <label>판매표시명 (선택)<input maxLength={120} placeholder="방문판매에서 보여줄 짧은 이름" value={productNameAbbr} onChange={(event) => setProductNameAbbr(event.target.value)} /><small>비워 두면 정식 상품명을 그대로 사용합니다.</small></label>
          <label>최소 재고관리 단위<input maxLength={20} required={creating} readOnly={!creating} value={baseUnitCode} onChange={event => setBaseUnitCode(event.target.value)} placeholder={creating ? 'EA' : '단위 조회 필요'} /><small>모든 재고·판매·반품 수량의 기준이며 생성 후 변경할 수 없습니다.</small></label>
          <label>메모<textarea maxLength={2000} rows={3} value={memo} onChange={event => setMemo(event.target.value)} /></label>
        </MasterSection>
        <MasterSection description="가격이 서로 다른 관련 제품을 목록에서 함께 보여줄 때만 제품군을 선택합니다." title="제품군 구성">
          <div className="family-product-link"><div className="form-row"><label>제품군<select value={productFamilyId} onChange={(event) => { setProductFamilyId(event.target.value); if (!event.target.value) setFamilyDisplayOrder('') }}><option value="">제품군 없음</option>{(familiesQuery.data ?? []).map((family) => <option key={family.id} value={family.id}>{family.name}</option>)}</select></label><label>제품군 내 표시순서<input disabled={!productFamilyId} min="0" required={Boolean(productFamilyId)} type="number" value={familyDisplayOrder} onChange={(event) => setFamilyDisplayOrder(event.target.value)} /></label></div></div>
        </MasterSection>
        <MasterSection description={creating ? '최초 가격은 오늘부터 적용되며 이후 판매 가격 탭에서 기간별로 관리할 수 있습니다.' : '변경 이유는 감사 이력에 남습니다. 사용 중지는 영향 확인 후 적용됩니다.'} title={creating ? '최초 판매 가격' : '변경 관리'}>
          {creating && <div className="form-row"><label>기준 판매가<input min="0" required step="1" type="number" value={defaultSalePrice} onChange={(event) => setDefaultSalePrice(event.target.value)} /></label><label>가격 등록 사유<input maxLength={500} placeholder="예: 신규 상품 최초 판매가" required value={priceChangeReason} onChange={(event) => setPriceChangeReason(event.target.value)} /></label></div>}
          {!creating && <label>변경 사유<input maxLength={500} placeholder="감사 이력에 남을 사유" required value={profileChangeReason} onChange={(event) => setProfileChangeReason(event.target.value)} /></label>}
          {!creating && <div className="catalog-status-control"><label>사용 상태<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="active">사용 중</option><option value="inactive">사용 중지</option></select></label>{product && status !== product.status && <button className="secondary-button" disabled={saving} onClick={() => void previewActivation()} type="button">상태 변경 영향 확인</button>}</div>}
        </MasterSection>
        {error && <div className="form-error">{error}</div>}
        <div className="form-actions master-form-actions">{creating && <button className="secondary-button" onClick={onCancelCreate} type="button">취소</button>}<button className="primary-button" disabled={saving || !categoryId || (creating ? !priceChangeReason.trim() || !baseUnitCode.trim() : !profileChangeReason.trim())} type="submit">{saving ? '저장 중…' : creating ? '상품 등록' : '변경 저장'}</button></div>
      </form>
    </div>
    <AuditActionDialog busy={saving} confirmDisabled={!activationPreview?.canChange} confirmLabel={status === 'active' ? '상품 활성화' : '상품 비활성화'} danger={status === 'inactive'} description="상품 상태 변경 전 판매 준비 상태와 차단 사유를 확인합니다." error={error} onCancel={() => setActivationPreview(null)} onConfirm={confirmActivation} open={activationPreview !== null} title={`${product?.name ?? '상품'} ${status === 'active' ? '활성화' : '비활성화'}`}><dl className="impact-summary"><div><dt>활성 규격</dt><dd>{activationPreview?.activeVariantCount ?? 0}개</dd></div><div><dt>현재 기본 판매가</dt><dd>{activationPreview?.hasCurrentDefaultSalePrice ? '등록됨' : '미등록'}</dd></div><div><dt>변경 가능</dt><dd>{activationPreview?.canChange ? '가능' : '차단됨'}</dd></div>{(activationPreview?.blockers ?? []).map((blocker) => <div className="full" key={blocker}><dt>차단 사유</dt><dd>{blocker}</dd></div>)}</dl></AuditActionDialog>
  </>
}

function VariantForm({ product, onReload, allowDeletion, onDeleted, onDeletionLock }: { product: Product; onReload: () => Promise<void>; allowDeletion: boolean; onDeleted: () => Promise<void>; onDeletionLock: (locked: boolean, currentLock: () => boolean) => () => void }) {
  const { requestContext } = useAuth()
  const [params] = useSearchParams()
  const [selectedId, setSelectedId] = useState(params.get('variant') ?? 'new')
  const operation = useCatalogOperation(`${product.id}:${selectedId}`)
  const selected = product.variants.find((variant) => variant.id === selectedId)
  const [displayName, setDisplayName] = useState('')
  const [specification, setSpecification] = useState('')
  const [sizeOption, setSizeOption] = useState('')
  const [displayOrder, setDisplayOrder] = useState('0')
  const [barcode, setBarcode] = useState('')
  const baseUnit = product.baseUnitCode ?? ''
  const [increment, setIncrement] = useState('1')
  const [status, setStatus] = useState('active')
  const [changeReason, setChangeReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [statusPending, setStatusPending] = useState(false)
  const [statusTarget, setStatusTarget] = useState<ProductVariant | null>(null)
  const [pendingCreate, setPendingCreate] = useState<CreateProductVariantRequest | null>(null)
  const [createdVariant, setCreatedVariant] = useState<ProductVariant | null>(null)
  const deletion = useCatalogDeletion({ productId: product.id, variantIds: selected ? [selected.id] : [], includeProduct: false,
    enabled: allowDeletion && selected !== undefined, scope: `editor:${selectedId}`, revision: JSON.stringify([product.versionToken, selected]), onDeleted })
  const createLocked = saving || pendingCreate !== null || createdVariant !== null || deletion.locked
  useEffect(() => onDeletionLock(deletion.locked, deletion.isLocked), [deletion.locked, deletion.isLocked, onDeletionLock])
  const dirty = Boolean(selected && (displayName !== selected.displayName || specification !== (selected.specificationText ?? '')
    || sizeOption !== (selected.sizeOption ?? '') || displayOrder !== (selected.displayOrder === undefined ? '' : String(selected.displayOrder))
    || barcode !== (selected.barcode ?? '') || increment !== String(selected.salesIncrementQuantity ?? 1)
    || status !== selected.status || changeReason !== ''))

  useEffect(() => {
    setDisplayName(selected?.displayName ?? '')
    setSpecification(selected?.specificationText ?? '')
    setSizeOption(selected?.sizeOption ?? '')
    setDisplayOrder(selected?.displayOrder === undefined ? selected ? '' : '0' : String(selected.displayOrder))
    setBarcode(selected?.barcode ?? '')
    setIncrement(String(selected?.salesIncrementQuantity ?? 1))
    setStatus(selected?.status ?? 'active')
    setChangeReason('')
    setError(null)
    setSaving(false)
    setStatusPending(false)
    setStatusTarget(null)
    setPendingCreate(null)
    setCreatedVariant(null)
  }, [selected])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!requestContext || !baseUnit || deletion.isLocked()) return
    const task = operation.begin(); if (!task) return
    setSaving(true)
    setError(null)
    try {
      const common = {
        variantName: selected?.variantName ?? null,
        displayName: displayName.trim(), specificationText: specification.trim() || null,
        sizeOption: sizeOption.trim(), displayOrder: displayOrder === '' ? undefined : Number(displayOrder),
        barcode: barcode.trim() || null, baseUnit: baseUnit.trim(), salesIncrementQuantity: Number(increment),
      }
      if (selected) {
        const body: UpdateProductVariantRequest = {
          ...common,
          status: statusTarget?.status ?? selected.status,
          versionToken: statusTarget?.versionToken ?? selected.versionToken,
          changeReason: changeReason.trim(),
        }
        const response = await api.put<ProductVariant, UpdateProductVariantRequest>(`/api/v1/products/${product.id}/variants/${selected.id}`, requestContext, body)
        if (!task.isCurrent()) return
        setStatusTarget(response.data)
        if (status !== response.data.status) {
          setStatusPending(true)
          return
        }
      } else {
        let accepted = createdVariant
        if (!accepted) {
          const body: CreateProductVariantRequest = pendingCreate ?? { ...common, idempotencyKey: crypto.randomUUID() }
          setPendingCreate(body)
          const response = await api.post<ProductVariant, CreateProductVariantRequest>(`/api/v1/products/${product.id}/variants`, requestContext, body)
          if (!task.isCurrent()) return
          accepted = response.data
          setCreatedVariant(accepted)
          setPendingCreate(null)
        }
        await onReload()
        if (!task.isCurrent()) return
        setSelectedId(accepted.id)
        return
      }
      if (!task.isCurrent()) return
      await onReload()
      if (!task.isCurrent()) return
      setSelectedId('new')
    } catch (caught) {
      if (!task.isCurrent()) return
      setError(message(caught, '상품 규격을 저장하지 못했습니다.'))
      if (caught instanceof ApiError && caught.status >= 400 && caught.status < 500 && caught.status !== 408) setPendingCreate(null)
    } finally { task.finish(); if (task.isCurrent()) setSaving(false) }
  }

  const confirmStatus = async (changeReason: string) => {
    if (!requestContext || !selected || deletion.isLocked()) return
    const task = operation.begin(); if (!task) return
    setSaving(true)
    setError(null)
    try {
      const body: ChangeCatalogStatusRequest = { status, changeReason, versionToken: statusTarget?.versionToken ?? selected.versionToken }
      await api.put<ProductVariant, ChangeCatalogStatusRequest>(`/api/v1/products/${product.id}/variants/${selected.id}/status`, requestContext, body)
      if (!task.isCurrent()) return
      setStatusPending(false)
      await onReload()
      if (!task.isCurrent()) return
      setSelectedId('new')
    } catch (caught) {
      if (!task.isCurrent()) return
      setError(message(caught, '상품 규격 상태를 변경하지 못했습니다.'))
    } finally { task.finish(); if (task.isCurrent()) setSaving(false) }
  }

  return <>
    <div className="master-tab-page master-tab-variant">
      <MasterTabIntro description="판매 가능한 SKU와 표시 이름, 기본 단위 및 수량 증분을 한곳에서 관리합니다." eyebrow="판매 단위" title="규격 관리" />
      <div className="master-entity-workspace">
        <aside aria-label="규격 목록" className="panel master-entity-rail">
          <div className="master-entity-rail-heading"><div><span>규격</span><strong>{product.variants.length}개</strong></div><button className="master-add-entity" disabled={createLocked} onClick={() => { if (!deletion.isLocked()) setSelectedId('new') }} type="button">+ 새 규격</button></div>
          <div className="master-entity-list">
            {product.variants.length === 0 && <MasterEmpty description="오른쪽에서 첫 판매 규격을 등록하세요." title="등록된 규격이 없습니다." />}
            {product.variants.map((variant) => <button aria-pressed={selectedId === variant.id} className={selectedId === variant.id ? 'active' : ''} disabled={createLocked} key={variant.id} onClick={() => { if (!deletion.isLocked()) setSelectedId(variant.id) }} type="button"><span><strong>{variant.displayName}</strong><small>{variant.variantCode ?? variant.sku ?? '코드 미등록'}</small></span><StatusBadge status={variant.status} /></button>)}
          </div>
        </aside>
        <form className="panel compact-form master-data-form master-entity-editor" onSubmit={submit}>
          <div className="master-editor-heading"><div><p className="eyebrow">{selected ? '선택한 규격' : '새 규격'}</p><h3>{selected?.displayName ?? '판매 규격 추가'}</h3></div>{selected && <StatusBadge status={selected.status} />}</div>
          <MasterSection description="종류/사이즈 코드는 새 규격을 저장할 때 자동 발급되며, 기존 코드는 유지됩니다." title="식별 정보">
            {selected && <p>종류/사이즈 코드: {selected.variantCode ?? selected.sku ?? '미등록'}</p>}
            <label>표시 이름<input disabled={createLocked} required value={displayName} onChange={(event) => setDisplayName(event.target.value)} /></label>
            <div className="form-row"><label>사이즈·옵션 (선택)<input disabled={createLocked} maxLength={180} value={sizeOption} onChange={(event) => setSizeOption(event.target.value)} /></label><label>표시 순서<input disabled={createLocked} min="0" max="2147483647" step="1" type="number" value={displayOrder} onChange={(event) => setDisplayOrder(event.target.value)} /></label></div>
            <label>규격 설명<input disabled={createLocked} value={specification} onChange={(event) => setSpecification(event.target.value)} /></label>
            <label>바코드<input disabled={createLocked} value={barcode} onChange={(event) => setBarcode(event.target.value)} /></label>
          </MasterSection>
          <MasterSection description="기본 단위와 판매 수량 증분은 주문 수량 입력의 기준이 됩니다." title="판매 기준">
            <div className="form-row"><label>기본 단위<input readOnly required value={baseUnit} placeholder="제품 단위 조회 필요" /><small>제품의 최소 재고관리 단위를 따르며 변경할 수 없습니다.</small></label><label>판매 증분 수량<input disabled={createLocked} min="1" required type="number" value={increment} onChange={(event) => setIncrement(event.target.value)} /></label></div>
            {selected && <div className="form-row"><label>사용 상태<select disabled={createLocked} value={status} onChange={(event) => setStatus(event.target.value)}><option value="active">사용 중</option><option value="inactive">사용 중지</option></select></label><label>변경 사유<input disabled={createLocked} maxLength={500} placeholder="규격 변경 사유" required value={changeReason} onChange={(event) => setChangeReason(event.target.value)} /></label></div>}
          </MasterSection>
          {error && <div className="form-error">{error}</div>}
          {pendingCreate && <p role="status">저장 결과가 불확실하여 입력을 잠갔습니다. 같은 작업으로 다시 확인합니다.</p>}
          {createdVariant && <p role="status">규격은 저장되었습니다. 목록을 다시 조회해 주세요.</p>}
          {allowDeletion && <CatalogDeletionFeedback controller={deletion} />}
          <div className="form-actions master-form-actions">{allowDeletion && selected && <CatalogDeletionAction controller={deletion} disabled={saving || statusPending} variantId={selected.id} name={selected.displayName} />}<button className="primary-button" disabled={saving || deletion.locked || !baseUnit || Boolean(selected && !changeReason.trim())} type="submit">{saving ? '저장 중…' : createdVariant ? '저장된 규격 다시 조회' : pendingCreate ? '같은 작업으로 다시 시도' : selected ? '규격 변경 저장' : '규격 추가'}</button></div>
        </form>
      </div>
    </div>
    <CatalogDeletionDialog controller={deletion} dirty={dirty} />
    <AuditActionDialog busy={saving} confirmLabel={status === 'active' ? '규격 활성화' : '규격 비활성화'} danger={status === 'inactive'} description="규격 상태 변경은 신규 거래에서 사용할 수 있는 판매 단위를 즉시 바꿉니다." error={error} onCancel={() => { setStatus(statusTarget?.status ?? selected?.status ?? 'active'); setStatusPending(false) }} onConfirm={confirmStatus} open={statusPending} title={`${selected?.displayName ?? '상품 규격'} 상태 변경`} />
  </>
}

function PackUnitForm({ product, onReload }: { product: Product; onReload: () => Promise<void> }) {
  const { requestContext } = useAuth()
  const [params] = useSearchParams()
  const [variantId, setVariantId] = useState(params.get('variant') ?? product.variants[0]?.id ?? '')
  const variant = product.variants.find((item) => item.id === variantId)
  const [packId, setPackId] = useState(params.get('pack') ?? 'new')
  const operation = useCatalogOperation(`${product.id}:${variantId}:${packId}`)
  const pack = variant?.packUnits.find((item) => item.id === packId)
  const [name, setName] = useState('')
  const [unitCode, setUnitCode] = useState('')
  const [purchaseEnabled, setPurchaseEnabled] = useState<boolean | undefined>(true)
  const [displayOrder, setDisplayOrder] = useState('0')
  const [conversion, setConversion] = useState('1')
  const [defaultPurchase, setDefaultPurchase] = useState(false)
  const [status, setStatus] = useState('active')
  const [changeReason, setChangeReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [conversionPreview, setConversionPreview] = useState<PackUnitChangePreviewResponse | null>(null)
  const [acknowledgedPack, setAcknowledgedPack] = useState<PackUnit | null>(null)

  useEffect(() => {
    setName(pack?.name ?? '')
    setUnitCode(pack?.unitCode ?? '')
    setPurchaseEnabled(pack ? pack.purchaseEnabled : true)
    setDisplayOrder(pack?.displayOrder === undefined ? pack ? '' : '0' : String(pack.displayOrder))
    setConversion(String(pack?.conversionQuantity ?? 1))
    setDefaultPurchase(pack?.defaultPurchase ?? false)
    setStatus(pack?.status ?? 'active')
    setChangeReason('')
    setError(null)
    setSaving(false)
    setConversionPreview(null)
    setAcknowledgedPack(null)
  }, [pack])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!requestContext || !variant) return
    const task = operation.begin(); if (!task) return
    setSaving(true)
    setError(null)
    try {
      if (pack) {
        const currentPack = acknowledgedPack ?? pack
        if (Number(conversion) !== currentPack.conversionQuantity) {
          const previewBody: PreviewPackUnitChangeRequest = { conversionQuantity: Number(conversion) }
          const response = await api.post<PackUnitChangePreviewResponse, PreviewPackUnitChangeRequest>(`/api/v1/products/${product.id}/variants/${variant.id}/pack-units/${pack.id}/conversion/preview`, requestContext, previewBody)
          if (!task.isCurrent()) return
          setConversionPreview(response.data)
          return
        }
        const body: UpdatePackUnitRequest = {
          name: name.trim(), conversionQuantity: currentPack.conversionQuantity, defaultPurchase, status,
          unitCode: unitCode.trim().toUpperCase() || undefined, purchaseEnabled, displayOrder: displayOrder === '' ? undefined : Number(displayOrder),
          versionToken: currentPack.versionToken, changeReason: changeReason.trim(),
        }
        await api.put<PackUnit, UpdatePackUnitRequest>(`/api/v1/products/${product.id}/variants/${variant.id}/pack-units/${pack.id}`, requestContext, body)
      } else {
        const body: CreatePackUnitRequest = { name: name.trim(), conversionQuantity: Number(conversion), defaultPurchase, unitCode: unitCode.trim().toUpperCase() || undefined, purchaseEnabled, displayOrder: displayOrder === '' ? undefined : Number(displayOrder) }
        await api.post<PackUnit, CreatePackUnitRequest>(`/api/v1/products/${product.id}/variants/${variant.id}/pack-units`, requestContext, body)
      }
      if (!task.isCurrent()) return
      await onReload()
      if (!task.isCurrent()) return
      setPackId('new')
    } catch (caught) {
      if (!task.isCurrent()) return
      setError(message(caught, '포장 단위를 저장하지 못했습니다.'))
    } finally { task.finish(); if (task.isCurrent()) setSaving(false) }
  }

  const confirmConversion = async (changeReason: string) => {
    if (!requestContext || !variant || !pack) return
    const task = operation.begin(); if (!task) return
    setSaving(true)
    setError(null)
    try {
      const changeBody: ChangePackUnitConversionRequest = { conversionQuantity: Number(conversion), changeReason, versionToken: acknowledgedPack?.versionToken ?? pack.versionToken }
      const converted = await api.put<PackUnit, ChangePackUnitConversionRequest>(`/api/v1/products/${product.id}/variants/${variant.id}/pack-units/${pack.id}/conversion`, requestContext, changeBody)
      if (!task.isCurrent()) return
      setAcknowledgedPack(converted.data)
      setConversionPreview(null)
      setChangeReason(changeReason)
      const updateBody: UpdatePackUnitRequest = {
        name: name.trim(), conversionQuantity: Number(conversion), defaultPurchase, status,
        unitCode: unitCode.trim().toUpperCase() || undefined, purchaseEnabled, displayOrder: displayOrder === '' ? undefined : Number(displayOrder),
        versionToken: converted.data.versionToken, changeReason,
      }
      await api.put<PackUnit, UpdatePackUnitRequest>(`/api/v1/products/${product.id}/variants/${variant.id}/pack-units/${pack.id}`, requestContext, updateBody)
      if (!task.isCurrent()) return
      setConversionPreview(null)
      await onReload()
      if (!task.isCurrent()) return
      setPackId('new')
    } catch (caught) {
      if (!task.isCurrent()) return
      setError(message(caught, '포장 환산 수량을 변경하지 못했습니다.'))
    } finally { task.finish(); if (task.isCurrent()) setSaving(false) }
  }

  return <>
    <div className="master-tab-page master-tab-pack">
      <MasterTabIntro description="매입 포장을 판매 기본 단위로 정확히 환산합니다. 변경된 환산값은 이후 입고부터 적용됩니다." eyebrow="매입 단위" title="포장 관리" />
      <div className="master-entity-workspace">
        <aside aria-label="포장 목록" className="panel master-entity-rail">
          <label className="master-rail-select">판매 규격<select required value={variantId} onChange={(event) => { setVariantId(event.target.value); setPackId('new') }}><option value="">규격 선택</option>{product.variants.map((item) => <option key={item.id} value={item.id}>{item.displayName}</option>)}</select></label>
          <div className="master-entity-rail-heading"><div><span>포장 단위</span><strong>{variant?.packUnits.length ?? 0}개</strong></div><button className="master-add-entity" disabled={!variant} onClick={() => setPackId('new')} type="button">+ 새 포장</button></div>
          <div className="master-entity-list">
            {variant && variant.packUnits.length === 0 && <MasterEmpty description="오른쪽에서 첫 매입 포장을 등록하세요." title="등록된 포장이 없습니다." />}
            {variant?.packUnits.map((item) => <button aria-pressed={packId === item.id} className={packId === item.id ? 'active' : ''} key={item.id} onClick={() => setPackId(item.id)} type="button"><span><strong>{item.name}</strong><small>{item.conversionQuantity} {product.baseUnitCode ?? variant.baseUnit}</small></span><StatusBadge status={item.status} /></button>)}
          </div>
        </aside>
        <form className="panel compact-form master-data-form master-entity-editor" onSubmit={submit}>
          <div className="master-editor-heading"><div><p className="eyebrow">{pack ? '선택한 포장' : '새 포장'}</p><h3>{pack?.name ?? '매입 포장 추가'}</h3></div>{pack && <StatusBadge status={pack.status} />}</div>
          {!variant && <MasterEmpty description="포장 단위를 만들 판매 규격이 먼저 필요합니다." title="규격을 선택하세요." />}
          {variant && <>
            <MasterSection description={`${variant.displayName} 규격에 입고되는 포장 이름과 환산 수량을 입력합니다.`} title="포장 기준">
              <div className="form-row"><label>포장 이름<input required value={name} onChange={(event) => setName(event.target.value)} /></label><label>기본 단위 환산 수량<input min="1" required type="number" value={conversion} onChange={(event) => setConversion(event.target.value)} /></label></div>
              <div className="form-row"><label>단위 코드<input maxLength={20} placeholder="예: BOX" value={unitCode} onChange={(event) => setUnitCode(event.target.value)} /><small>같은 규격 안에서 중복되지 않는 코드를 입력합니다. 비워 두면 기존 코드 또는 자동 코드가 적용됩니다.</small></label><label>표시 순서<input min="0" max="2147483647" step="1" type="number" value={displayOrder} onChange={(event) => setDisplayOrder(event.target.value)} /></label></div>
              <label>매입 입력 사용<select value={purchaseEnabled === undefined ? 'unknown' : String(purchaseEnabled)} onChange={(event) => { const enabled = event.target.value === 'true'; setPurchaseEnabled(enabled); if (!enabled) setDefaultPurchase(false) }}>{purchaseEnabled === undefined && <option value="unknown">현재 설정 확인 필요</option>}<option value="true">사용</option><option value="false">사용 안 함</option></select><small>사용하지 않는 단위는 새로운 매입 입력에서 선택할 수 없습니다.</small></label>
              <label className="checkbox-field"><input checked={defaultPurchase} disabled={purchaseEnabled !== true} onChange={(event) => setDefaultPurchase(event.target.checked)} type="checkbox" />기본 매입 단위로 사용</label>
            </MasterSection>
            {pack && <MasterSection description="포장 상태와 변경 사유는 입고 기준정보의 감사 이력에 남습니다." title="변경 관리"><div className="form-row"><label>사용 상태<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="active">사용 중</option><option value="inactive">사용 중지</option></select></label><label>변경 사유<input maxLength={500} placeholder="포장 단위 변경 사유" required value={changeReason} onChange={(event) => setChangeReason(event.target.value)} /></label></div></MasterSection>}
            {error && <div className="form-error">{error}</div>}
            <div className="form-actions master-form-actions"><button className="primary-button" disabled={saving || Boolean(pack && !changeReason.trim())} type="submit">{saving ? '저장 중…' : pack ? '포장 변경 저장' : '포장 단위 추가'}</button></div>
          </>}
        </form>
      </div>
    </div>
    <AuditActionDialog busy={saving} confirmLabel="환산 수량 변경" description="새 환산 수량은 이후 입고부터 적용되며 과거 거래의 환산 스냅샷은 유지됩니다." error={error} onCancel={() => setConversionPreview(null)} onConfirm={confirmConversion} open={conversionPreview !== null} title={`${pack?.name ?? '포장 단위'} 환산 변경`}><dl className="impact-summary"><div><dt>현재 환산 수량</dt><dd>{conversionPreview?.currentConversionQuantity ?? 0}</dd></div><div><dt>변경 환산 수량</dt><dd>{conversionPreview?.proposedConversionQuantity ?? 0}</dd></div><div><dt>변경 배수</dt><dd>{conversionPreview?.conversionMultiplier ?? '-'}</dd></div><div><dt>과거 거래</dt><dd>{conversionPreview?.historicalTransactionsRemainUnchanged ? '변경 없음' : '영향 확인 필요'}</dd></div></dl></AuditActionDialog>
  </>
}

function ProductPriceForm({ product }: { product: Product }) {
  const { requestContext } = useAuth()
  const operation = useCatalogOperation(product.id)
  const pricesQuery = useApiQuery<ProductPrice[]>(`/api/v1/products/${product.id}/prices`)
  const [unitPrices, setUnitPrices] = useState<Record<ProductPriceType, string>>(emptyProductPrices)
  const [effectiveFrom, setEffectiveFrom] = useState(localToday())
  const [effectiveTo, setEffectiveTo] = useState('')
  const [changeReason, setChangeReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const prices = useMemo(() => pricesQuery.data ?? [], [pricesQuery.data])
  const currentPrices = useMemo(() => Object.fromEntries(PRODUCT_PRICE_TYPES.map((type) => [type, effectiveProductPrice(prices, type, localToday())])) as Record<ProductPriceType, ProductPrice | undefined>, [prices])
  const periods = useMemo(() => groupProductPricePeriods(prices), [prices])

  useEffect(() => {
    setUnitPrices(emptyProductPrices())
    setEffectiveFrom(localToday())
    setEffectiveTo('')
    setChangeReason('')
    setError(null)
    setSaving(false)
  }, [product.id])

  useEffect(() => {
    setUnitPrices((current) => Object.values(current).some(Boolean) ? current : Object.fromEntries(
      PRODUCT_PRICE_TYPES.map((type) => [type, currentPrices[type] ? String(currentPrices[type]?.unitPrice) : '']),
    ) as Record<ProductPriceType, string>)
  }, [currentPrices])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!requestContext) return
    if (PRODUCT_PRICE_TYPES.some(type => !isWholeWonProposalPrice(unitPrices[type]))) {
      setError(WHOLE_WON_PROPOSAL_PRICE_MESSAGE)
      return
    }
    const task = operation.begin(); if (!task) return
    setSaving(true)
    setError(null)
    try {
      const body: CreateProductPricePeriodRequest = {
        defaultSaleUnitPrice: Number(unitPrices.default_sale),
        dispatchUnitPrice: Number(unitPrices.dispatch),
        recommendedRetailUnitPrice: Number(unitPrices.recommended_retail),
        effectiveFrom,
        effectiveTo: effectiveTo || null,
        changeReason: changeReason.trim(),
      }
      await api.post<ProductPricePeriodResponse, CreateProductPricePeriodRequest>(`/api/v1/products/${product.id}/price-periods`, requestContext, body)
      if (!task.isCurrent()) return
      setUnitPrices(emptyProductPrices())
      setEffectiveTo('')
      setChangeReason('')
      await pricesQuery.reload()
    } catch (caught) {
      if (!task.isCurrent()) return
      setError(message(caught, '상품 가격을 저장하지 못했습니다.'))
    } finally { task.finish(); if (task.isCurrent()) setSaving(false) }
  }

  return <div className="master-tab-page master-tab-price">
    <MasterTabIntro description="기본 판매가·영업 공급가·권장 소비자가를 하나의 적용일정으로 함께 관리합니다." eyebrow="기간별 가격" title="판매 가격 관리" />
    <div className="catalog-price-stack price-workspace">
    <section aria-label="오늘 적용 가격" className="panel current-price-overview">
      <div className="current-price-overview-heading"><div><p className="eyebrow">현재 가격</p><h2>오늘 적용 중인 3가지 가격</h2></div><span>{formatDate(localToday())} 기준</span></div>
      <div className="current-price-grid">{PRODUCT_PRICE_TYPES.map((type) => <div key={type}><span>{priceTypeLabel(type)}</span><strong>{currentPrices[type] ? formatCatalogPrice(currentPrices[type]!.unitPrice) : '미등록'}</strong></div>)}</div>
    </section>
    <form className="panel compact-form master-data-form price-schedule-form" onSubmit={submit}>
      <div><p className="eyebrow">판매 가격 일정</p><h2>새 적용 기간 만들기</h2><p>세 가격은 같은 시작일과 종료일로 한 번에 저장됩니다. 현재 값을 바탕으로 변경할 가격만 수정하세요.</p></div>
      <div className="price-entry-grid">{PRODUCT_PRICE_TYPES.map((type) => <label className="price-entry-card" key={type}><span className="price-entry-heading"><strong>{priceTypeLabel(type)}</strong><small>현재 {currentPrices[type] ? formatCatalogPrice(currentPrices[type]!.unitPrice) : '미등록'}</small></span><span className="price-entry-control"><input aria-label={`${priceTypeLabel(type)} 새 단가`} disabled={pricesQuery.loading} min="0" placeholder="0" required step="1" type="number" value={unitPrices[type]} onChange={(event) => setUnitPrices((current) => ({ ...current, [type]: event.target.value }))} /><b>원</b></span></label>)}</div>
      <fieldset className="price-calendar-card"><legend>적용 기간</legend><div className="price-date-grid"><label><span>시작일 <em>필수</em></span><input required type="date" value={effectiveFrom} onChange={(event) => setEffectiveFrom(event.target.value)} /></label><span aria-hidden="true" className="price-date-arrow">→</span><label><span>종료일 <em>선택</em></span><input min={effectiveFrom} type="date" value={effectiveTo} onChange={(event) => setEffectiveTo(event.target.value)} /></label></div><div className="date-presets"><button onClick={() => setEffectiveFrom(localToday())} type="button">오늘부터</button><button onClick={() => setEffectiveFrom(firstDayOfNextMonth())} type="button">다음 달 1일부터</button><button onClick={() => setEffectiveTo('')} type="button">종료일 없이</button></div><p className="date-range-preview"><b>{formatDate(effectiveFrom)}</b>부터 <b>{effectiveTo ? formatDate(effectiveTo) : '종료일 없이'}</b> 적용 · 직전 이력은 {formatDate(previousDay(effectiveFrom))}에 종료</p></fieldset>
      <label>변경 사유<textarea maxLength={500} onChange={(event) => setChangeReason(event.target.value)} placeholder="가격을 변경하는 이유를 남겨 주세요." required rows={3} value={changeReason} /></label>
      {error && <div className="form-error">{error}</div>}<div className="form-actions master-form-actions"><span>3개 가격 · 1개 적용 기간</span><button className="primary-button" disabled={pricesQuery.loading || saving || PRODUCT_PRICE_TYPES.some((type) => unitPrices[type] === '') || !changeReason.trim() || Boolean(effectiveTo && effectiveTo < effectiveFrom)} type="submit">{saving ? '저장 중…' : '3개 가격 일정 저장'}</button></div>
    </form>
    <section className="panel compact-history price-timeline-panel"><div className="history-heading"><div><p className="eyebrow">가격 타임라인</p><h3>기간별 3가지 가격 이력</h3><p>각 기간은 세 가격을 한 묶음으로 보여 줍니다.</p></div><span>{periods.length}개 기간</span></div><QueryState correlationId={pricesQuery.correlationId} empty={!pricesQuery.loading && !pricesQuery.error && periods.length === 0} emptyTitle="가격 이력이 없습니다." error={pricesQuery.error} loading={pricesQuery.loading} onRetry={() => void pricesQuery.reload()} /><div className="price-timeline">{periods.map((period) => { const state = pricePeriodState(period); return <article className={`price-period-card ${state}`} key={`${period.effectiveFrom}:${period.effectiveTo ?? ''}`}><header><div><span>{state === 'future' ? '예약' : state === 'past' ? '종료' : '현재 적용'}</span><strong>{formatDate(period.effectiveFrom)} — {period.effectiveTo ? formatDate(period.effectiveTo) : '계속'}</strong></div><small>{state === 'future' ? '적용 예정' : '이력 보존'}</small></header><div className="period-price-grid">{PRODUCT_PRICE_TYPES.map((type) => <div key={type}><span>{priceTypeLabel(type)}</span><strong>{period.prices[type] ? formatCatalogPrice(period.prices[type]!.unitPrice) : '미등록'}</strong></div>)}</div></article> })}</div></section>
    </div>
  </div>
}

type ProductPriceType = 'default_sale' | 'dispatch' | 'recommended_retail'

interface ProductPricePeriodView {
  effectiveFrom: string
  effectiveTo: string | null
  prices: Partial<Record<ProductPriceType, ProductPrice>>
}

const PRODUCT_PRICE_TYPES: ProductPriceType[] = ['dispatch', 'default_sale', 'recommended_retail']

function emptyProductPrices(): Record<ProductPriceType, string> {
  return { default_sale: '', dispatch: '', recommended_retail: '' }
}

function effectiveProductPrice(prices: ProductPrice[], priceType: ProductPriceType, effectiveOn: string) {
  return prices.find((price) => price.priceType === priceType && price.status === 'active' && price.effectiveFrom <= effectiveOn && (!price.effectiveTo || price.effectiveTo >= effectiveOn))
}

function groupProductPricePeriods(prices: ProductPrice[]): ProductPricePeriodView[] {
  const periods = new Map<string, ProductPricePeriodView>()
  prices.forEach((price) => {
    const key = `${price.effectiveFrom}:${price.effectiveTo ?? ''}`
    const period = periods.get(key) ?? { effectiveFrom: price.effectiveFrom, effectiveTo: price.effectiveTo, prices: {} }
    if (PRODUCT_PRICE_TYPES.includes(price.priceType as ProductPriceType)) period.prices[price.priceType as ProductPriceType] = price
    periods.set(key, period)
  })
  return [...periods.values()].sort((left, right) => right.effectiveFrom.localeCompare(left.effectiveFrom))
}

function pricePeriodState(period: ProductPricePeriodView) {
  if (period.effectiveFrom > localToday()) return 'future'
  if (period.effectiveTo && period.effectiveTo < localToday()) return 'past'
  return 'current'
}

function firstDayOfNextMonth() {
  const date = new Date()
  return new Date(date.getFullYear(), date.getMonth() + 1, 1, 12).toISOString().slice(0, 10)
}

function previousDay(value: string) {
  const date = new Date(`${value}T12:00:00`)
  date.setDate(date.getDate() - 1)
  return date.toISOString().slice(0, 10)
}

function ProductSupplierWorkspace({ product }: { product: Product }) {
  const { requestContext } = useAuth()
  const suppliersQuery = usePagedApiQuery<Supplier>('/api/v1/suppliers')
  const [supplierId, setSupplierId] = useState('')
  const operation = useCatalogOperation(`${product.id}:${supplierId}`)
  const [supplierProductCode, setSupplierProductCode] = useState('')
  const [supplierProductName, setSupplierProductName] = useState('')
  const [purchasePrice, setPurchasePrice] = useState('')
  const [effectiveFrom, setEffectiveFrom] = useState(localToday())
  const [effectiveTo, setEffectiveTo] = useState('')
  const [changeReason, setChangeReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  const [acknowledgedMappings, setAcknowledgedMappings] = useState<Record<string, SupplierProductMapping>>({})
  const suppliers = useMemo(() => suppliersQuery.data ?? [], [suppliersQuery.data])
  const displayedSuppliers = useMemo(() => suppliers.map((supplier) => {
    const acknowledged = acknowledgedMappings[supplier.id]
    const serverHasMapping = supplier.productMappings.some((mapping) => mapping.productId === product.id)
    return acknowledged && !serverHasMapping
      ? { ...supplier, productMappings: [...supplier.productMappings, acknowledged] }
      : supplier
  }), [acknowledgedMappings, product.id, suppliers])
  const selectedSupplier = displayedSuppliers.find((supplier) => supplier.id === supplierId) ?? null
  const selectedMapping = selectedSupplier?.productMappings.find((mapping) => mapping.productId === product.id) ?? null
  const connected = useMemo(() => displayedSuppliers.flatMap((supplier) => {
    const mapping = supplier.productMappings.find((item) => item.productId === product.id)
    return mapping ? [{ supplier, mapping }] : []
  }), [displayedSuppliers, product.id])

  useEffect(() => {
    if (!supplierId && displayedSuppliers.length > 0) setSupplierId(connected[0]?.supplier.id ?? displayedSuppliers[0].id)
  }, [connected, displayedSuppliers, supplierId])

  useEffect(() => {
    setAcknowledgedMappings((current) => {
      const next = { ...current }
      let changed = false
      Object.entries(current).forEach(([acknowledgedSupplierId, acknowledged]) => {
        const serverSupplier = suppliers.find((supplier) => supplier.id === acknowledgedSupplierId)
        if (serverSupplier?.productMappings.some((mapping) => mapping.id === acknowledged.id)) {
          delete next[acknowledgedSupplierId]
          changed = true
        }
      })
      return changed ? next : current
    })
  }, [suppliers])

  useEffect(() => {
    setAcknowledgedMappings({})
  }, [product.id])

  useEffect(() => {
    setSupplierProductCode(product.code ?? '')
    setSupplierProductName(product.name)
    setPurchasePrice('')
    setEffectiveFrom(localToday())
    setEffectiveTo('')
    setChangeReason('')
    setError(null)
    setSuccess(null)
    setSaving(false)
  }, [product.code, product.id, product.name, supplierId])

  useEffect(() => {
    if (!selectedMapping) return
    setSupplierProductCode(selectedMapping.supplierProductCode ?? product.code ?? '')
    setSupplierProductName(selectedMapping.supplierProductName ?? product.name)
  }, [product.code, product.name, selectedMapping])

  const save = async (event: FormEvent) => {
    event.preventDefault()
    if (!requestContext || !selectedSupplier) return
    const task = operation.begin(); if (!task) return
    setSaving(true)
    setError(null)
    setSuccess(null)
    let mappingCreated = false
    try {
      let mapping = selectedMapping
      if (!mapping) {
        const mappingBody: CreateSupplierProductRequest = {
          productId: product.id,
          supplierProductCode: supplierProductCode.trim() || null,
          supplierProductName: supplierProductName.trim() || null,
          courierDirectEnabled: false,
        }
        const response = await api.post<SupplierProductMapping, CreateSupplierProductRequest>(`/api/v1/suppliers/${selectedSupplier.id}/products`, requestContext, mappingBody)
        if (!task.isCurrent()) return
        const createdMapping = response.data
        mapping = createdMapping
        mappingCreated = true
        setAcknowledgedMappings((current) => ({ ...current, [selectedSupplier.id]: createdMapping }))
      }
      if (purchasePrice !== '') {
        const priceBody: CreateSupplierProductPriceRequest = {
          purchaseBaseUnitPrice: Number(purchasePrice),
          effectiveFrom,
          effectiveTo: effectiveTo || null,
          changeReason: changeReason.trim(),
        }
        const priceResponse = await api.post<SupplierProductPrice, CreateSupplierProductPriceRequest>(`/api/v1/suppliers/${selectedSupplier.id}/products/${mapping.id}/prices`, requestContext, priceBody)
        if (!task.isCurrent()) return
        if (mappingCreated) {
          const createdMappingWithPrice = { ...mapping, prices: [priceResponse.data, ...(mapping.prices ?? [])] }
          mapping = createdMappingWithPrice
          setAcknowledgedMappings((current) => ({ ...current, [selectedSupplier.id]: createdMappingWithPrice }))
        }
      }
      await suppliersQuery.reload()
      if (!task.isCurrent()) return
      setPurchasePrice('')
      setEffectiveTo('')
      setChangeReason('')
      setSuccess(purchasePrice !== '' ? '매입처 연결과 매입가 일정을 저장했습니다.' : '매입처 연결을 저장했습니다.')
    } catch (caught) {
      if (!task.isCurrent()) return
      if (mappingCreated) await suppliersQuery.reload()
      if (!task.isCurrent()) return
      setError(message(caught, '매입처 연결과 매입 가격을 저장하지 못했습니다.'))
    } finally { task.finish(); if (task.isCurrent()) setSaving(false) }
  }

  return <div className="master-tab-page master-tab-supplier">
    <MasterTabIntro description="연결된 매입처와 현재 매입가를 비교하고, 새 상품 연결과 다음 가격 기간을 같은 흐름에서 저장합니다." eyebrow="상품별 매입" title="매입처 연결 관리" />
    <div className="supplier-link-workspace">
      <section className="panel supplier-link-overview"><div><p className="eyebrow">매입처 연결 현황</p><h2>{connected.length}개 매입처에서 취급</h2><p>매입처별 상품 코드와 가격 기간을 한 화면에서 비교합니다.</p></div><div className="supplier-link-cards">{connected.length === 0 ? <MasterEmpty description="오른쪽에서 첫 매입처와 시작 매입가를 등록하세요." title="아직 연결된 매입처가 없습니다." /> : connected.map(({ supplier, mapping }) => { const prices = [...(mapping.prices ?? [])].sort((left, right) => right.effectiveFrom.localeCompare(left.effectiveFrom)); const current = prices.find((price) => price.effectiveFrom <= localToday() && (!price.effectiveTo || price.effectiveTo >= localToday())); return <button className={supplier.id === supplierId ? 'active' : ''} key={mapping.id} onClick={() => setSupplierId(supplier.id)} type="button"><span><b>{supplier.name}</b><small>{supplier.code} · {mapping.supplierProductCode ?? '매입처 코드 없음'}</small></span><span><strong>{current ? formatCatalogPrice(current.purchaseBaseUnitPrice) : '현재 매입가 없음'}</strong><StatusBadge status={mapping.status} /></span></button> })}</div></section>
      <form className="panel compact-form master-data-form supplier-link-editor" onSubmit={save}><div><p className="eyebrow">{selectedMapping ? '매입 가격 일정' : '새 매입처 연결'}</p><h2>{selectedSupplier?.name ?? '매입처를 선택하세요'}</h2><p>{selectedMapping ? '연결 정보와 기존 가격을 확인하고 다음 적용 기간을 추가합니다.' : '상품 연결과 최초 매입가를 한 번에 저장할 수 있습니다.'}</p></div><label>매입처<select required value={supplierId} onChange={(event) => setSupplierId(event.target.value)}><option value="">매입처 선택</option>{displayedSuppliers.filter((supplier) => supplier.status === 'active').map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name} · {supplier.code}</option>)}</select></label><div className="form-row"><label>매입처 상품 코드<input disabled={Boolean(selectedMapping)} value={supplierProductCode} onChange={(event) => setSupplierProductCode(event.target.value)} /></label><label>매입처 상품명<input disabled={Boolean(selectedMapping)} value={supplierProductName} onChange={(event) => setSupplierProductName(event.target.value)} /></label></div>{selectedMapping && <div className="supplier-price-history"><strong>매입가 이력</strong>{[...(selectedMapping.prices ?? [])].sort((left, right) => right.effectiveFrom.localeCompare(left.effectiveFrom)).map((price) => <div key={price.id}><span>{formatCatalogPrice(price.purchaseBaseUnitPrice)}</span><small>{formatDate(price.effectiveFrom)} — {price.effectiveTo ? formatDate(price.effectiveTo) : '계속'}</small></div>)}</div>}<label className="price-amount-field">{selectedMapping ? '새 매입가' : '최초 매입가 (선택)'}<span><input min="0" step="0.0001" type="number" value={purchasePrice} onChange={(event) => setPurchasePrice(event.target.value)} /><b>원</b></span></label>{purchasePrice !== '' && <><fieldset className="price-calendar-card"><legend>매입가 적용 기간</legend><div className="price-date-grid"><label><span>시작일 <em>필수</em></span><input required type="date" value={effectiveFrom} onChange={(event) => setEffectiveFrom(event.target.value)} /></label><span aria-hidden="true" className="price-date-arrow">→</span><label><span>종료일 <em>선택</em></span><input min={effectiveFrom} type="date" value={effectiveTo} onChange={(event) => setEffectiveTo(event.target.value)} /></label></div><p className="date-range-preview">직전 매입가는 {formatDate(previousDay(effectiveFrom))}까지 자동 적용됩니다.</p></fieldset><label>등록 사유<textarea maxLength={500} placeholder="예: 9월 매입 계약 단가 반영" required rows={3} value={changeReason} onChange={(event) => setChangeReason(event.target.value)} /></label></>}{success && <div className="form-success" role="status">{success}</div>}{error && <div className="form-error">{error}</div>}<div className="form-actions master-form-actions"><button className="primary-button" disabled={saving || !selectedSupplier || Boolean(purchasePrice !== '' && (!changeReason.trim() || (effectiveTo && effectiveTo < effectiveFrom)))} type="submit">{saving ? '저장 중…' : selectedMapping ? '새 매입가 일정 저장' : '매입처 연결 저장'}</button></div></form>
    </div>
  </div>
}

function MasterTabIntro({ description, eyebrow, title }: { description: string; eyebrow: string; title: string }) {
  return <header className="master-tab-intro"><div><p className="eyebrow">{eyebrow}</p><h2>{title}</h2></div><p>{description}</p></header>
}

function MasterSection({ children, description, title }: { children: ReactNode; description?: string; title: string }) {
  return <section className="master-form-section"><div className="master-form-section-heading"><h3>{title}</h3>{description && <p>{description}</p>}</div><div className="master-form-section-body">{children}</div></section>
}

function MasterEmpty({ description, title }: { description: string; title: string }) {
  return <div className="master-empty"><span aria-hidden="true">+</span><div><strong>{title}</strong><p>{description}</p></div></div>
}

function Tab({ active, description, index, label, onClick, disabled = false }: { active: boolean; description: string; index: string; label: string; onClick: () => void; disabled?: boolean }) {
  return <button disabled={disabled} aria-label={label} aria-selected={active} className={active ? 'active' : ''} onClick={onClick} role="tab" type="button"><span className="master-tab-index">{index}</span><span className="master-tab-copy"><strong>{label}</strong><small>{description}</small></span></button>
}

function message(caught: unknown, fallback: string) {
  return caught instanceof ApiError ? caught.message : fallback
}

function priceTypeLabel(value: string) {
  if (value === 'dispatch') return '담당자출고가'
  if (value === 'recommended_retail') return '권장 소비자가'
  return '거래처매출가'
}

function localToday() {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

function formatCatalogPrice(value: number) { return new Intl.NumberFormat('ko-KR', { style: 'currency', currency: 'KRW', maximumFractionDigits: 4 }).format(value) }
