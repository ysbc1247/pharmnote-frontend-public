import { useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, ApiError } from '../../api/client'
import type {
  AuditedSupplierActionRequest,
  ChangeSupplierCapabilityRequest,
  ChangeSupplierStatusRequest,
  CreateSupplierProductRequest,
  CreateSupplierProductPriceRequest,
  CreateSupplierRequest,
  SupplierProductMappingResponse,
  SupplierProductPriceResponse,
  UpdateFutureSupplierProductPriceRequest,
  UpdateSupplierRequest,
  UpsertSupplierProductRequest,
} from '../../api/generated'
import type { Product, ProductFamily, Supplier, UserSummary } from '../../api/types'
import { useApiQuery } from '../../api/useApiQuery'
import { useApiPagedQuery } from '../../api/useApiPagedQuery'
import { useAuth } from '../../auth/authContextState'
import { changeSupplierWarehouseReceiptCapability } from '../../inventory/inventoryCountApi'
import { AuditActionDialog } from '../../shared/AuditActionDialog'
import { QueryState } from '../../shared/QueryState'
import { StatusBadge } from '../../shared/StatusBadge'
import { formatCurrency, formatDate } from '../../shared/format'

type SupplierTab = 'supplier' | 'mapping' | 'price'

interface SupplierAdminPanelProps {
  supplier: Supplier | null
  creating: boolean
  products: Product[]
  users: UserSummary[]
  productLoading: boolean
  productError: string | null
  onCancelCreate: () => void
  onCreated: (id: string) => void
  onReload: () => Promise<void>
}

export function SupplierAdminPanel(props: SupplierAdminPanelProps) {
  const [searchParams, setSearchParams] = useSearchParams()
  const requestedTab = searchParams.get('tab')
  const tab: SupplierTab = !props.creating && (requestedTab === 'mapping' || requestedTab === 'price') ? requestedTab : 'supplier'

  return <aside className="supplier-admin-panel">
    <div className="tab-bar" role="tablist" aria-label="매입처 기준정보 종류">
      <Tab active={tab === 'supplier'} label="매입처" onClick={() => changeTab('supplier')} />
      {!props.creating && props.supplier && <>
        <Tab active={tab === 'mapping'} label="취급 상품" onClick={() => changeTab('mapping')} />
        <Tab active={tab === 'price'} label="매입가" onClick={() => changeTab('price')} />
      </>}
    </div>
    {tab === 'supplier' && <SupplierForm {...props} />}
    {tab === 'mapping' && props.supplier && <SupplierMappingForm onReload={props.onReload} productError={props.productError} productLoading={props.productLoading} products={props.products} supplier={props.supplier} />}
    {tab === 'price' && props.supplier && <SupplierPriceForm products={props.products} supplier={props.supplier} />}
  </aside>

  function changeTab(nextTab: SupplierTab) {
    const next = new URLSearchParams(searchParams)
    if (nextTab === 'supplier') next.delete('tab')
    else next.set('tab', nextTab)
    setSearchParams(next)
  }
}

function SupplierForm({ supplier, creating, users, onCancelCreate, onCreated, onReload }: SupplierAdminPanelProps) {
  const { requestContext } = useAuth()
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [businessNumber, setBusinessNumber] = useState('')
  const [contactName, setContactName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [address, setAddress] = useState('')
  const [supplierUserId, setSupplierUserId] = useState('')
  const [courierDirectEnabled, setCourierDirectEnabled] = useState(false)
  const [warehouseReceiptEnabled, setWarehouseReceiptEnabled] = useState(false)
  const [notes, setNotes] = useState('')
  const [status, setStatus] = useState('active')
  const [profileChangeReason, setProfileChangeReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [capabilityPending, setCapabilityPending] = useState(false)
  const [warehouseCapabilityPending, setWarehouseCapabilityPending] = useState(false)
  const [statusPending, setStatusPending] = useState(false)
  const supplierUsers = users.filter((user) => (user.roles ?? [user.role]).includes('supplier'))

  useEffect(() => {
    setCode(supplier?.code ?? '')
    setName(supplier?.name ?? '')
    setBusinessNumber(supplier?.businessRegistrationNumber ?? '')
    setContactName(supplier?.contactName ?? '')
    setPhone(supplier?.phone ?? '')
    setEmail(supplier?.email ?? '')
    setAddress(supplier?.address ?? '')
    setSupplierUserId(supplier?.supplierUserId ?? '')
    setCourierDirectEnabled(supplier?.courierDirectEnabled ?? false)
    setWarehouseReceiptEnabled(supplier?.warehouseReceiptEnabled ?? false)
    setNotes(supplier?.notes ?? '')
    setStatus(supplier?.status ?? 'active')
    setProfileChangeReason('')
    setError(null)
  }, [creating, supplier])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!requestContext) return
    setSaving(true)
    setError(null)
    try {
      if (creating) {
        const body: CreateSupplierRequest = {
          code: code.trim(), name: name.trim(), businessRegistrationNumber: value(businessNumber),
          contactName: value(contactName), phone: value(phone), email: value(email), address: value(address),
          supplierUserId: supplierUserId || null,
          courierDirectEnabled,
          notes: value(notes),
        }
        const response = await api.post<Supplier, CreateSupplierRequest>('/api/v1/suppliers', requestContext, body)
        await onReload()
        onCreated(response.data.id)
      } else if (supplier) {
        const body: UpdateSupplierRequest = {
          name: name.trim(), businessRegistrationNumber: value(businessNumber), contactName: value(contactName),
          phone: value(phone), email: value(email), address: value(address), supplierUserId: supplierUserId || null,
          courierDirectEnabled: supplier.courierDirectEnabled, notes: value(notes), status: supplier.status,
          versionToken: supplier.versionToken, changeReason: profileChangeReason.trim(),
        }
        await api.put<Supplier, UpdateSupplierRequest>(`/api/v1/suppliers/${supplier.id}`, requestContext, body)
        await onReload()
      }
    } catch (caught) {
      setError(message(caught, '매입처 정보를 저장하지 못했습니다.'))
    } finally { setSaving(false) }
  }

  const confirmCapability = async (changeReason: string) => {
    if (!requestContext || !supplier) return
    setSaving(true)
    setError(null)
    try {
      const body: ChangeSupplierCapabilityRequest = { enabled: courierDirectEnabled, changeReason, versionToken: supplier.versionToken }
      await api.put<Supplier, ChangeSupplierCapabilityRequest>(`/api/v1/suppliers/${supplier.id}/courier-capability`, requestContext, body)
      setCapabilityPending(false)
      await onReload()
    } catch (caught) {
      setError(message(caught, '매입처 직송 사용 상태를 변경하지 못했습니다.'))
    } finally { setSaving(false) }
  }

  const confirmStatus = async (changeReason: string) => {
    if (!requestContext || !supplier) return
    setSaving(true)
    setError(null)
    try {
      const body: ChangeSupplierStatusRequest = { status, changeReason, versionToken: supplier.versionToken }
      await api.put<Supplier, ChangeSupplierStatusRequest>(`/api/v1/suppliers/${supplier.id}/status`, requestContext, body)
      setStatusPending(false)
      await onReload()
    } catch (caught) {
      setError(message(caught, '매입처 사용 상태를 변경하지 못했습니다.'))
    } finally { setSaving(false) }
  }

  const confirmWarehouseCapability = async (changeReason: string) => {
    if (!requestContext || !supplier) return
    setSaving(true)
    setError(null)
    try {
      await changeSupplierWarehouseReceiptCapability(
        requestContext,
        supplier.id,
        {
          enabled: warehouseReceiptEnabled,
          changeReason,
          versionToken: supplier.versionToken,
        },
      )
      setWarehouseCapabilityPending(false)
      await onReload()
    } catch (caught) {
      setError(message(caught, '중앙 창고 입고 검색 설정을 변경하지 못했습니다.'))
    } finally { setSaving(false) }
  }

  return <><form className="panel compact-form" onSubmit={submit}>
    <div><p className="eyebrow">매입처</p><h2>{creating ? '새 매입처 등록' : '매입처 정보 변경'}</h2></div>
    <div className="form-row"><label>매입처 코드<input disabled={!creating} required value={code} onChange={(event) => setCode(event.target.value)} /></label><label>매입처명<input required value={name} onChange={(event) => setName(event.target.value)} /></label></div>
    <label>사업자 등록번호<input value={businessNumber} onChange={(event) => setBusinessNumber(event.target.value)} /></label>
    <div className="form-row"><label>담당자<input value={contactName} onChange={(event) => setContactName(event.target.value)} /></label><label>연락처<input value={phone} onChange={(event) => setPhone(event.target.value)} /></label></div>
    <label>이메일<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
    <label>주소<input value={address} onChange={(event) => setAddress(event.target.value)} /></label>
    <label>매입처 로그인 연결<select value={supplierUserId} onChange={(event) => setSupplierUserId(event.target.value)}><option value="">연결하지 않음</option>{supplierUsers.map((user) => <option key={user.id} value={user.id}>{user.displayName}</option>)}</select></label>
    <div className="catalog-status-control"><label className="checkbox-field"><input checked={courierDirectEnabled} onChange={(event) => setCourierDirectEnabled(event.target.checked)} type="checkbox" />매입처 직송 사용</label>{supplier && courierDirectEnabled !== supplier.courierDirectEnabled && <button className="secondary-button" disabled={saving} onClick={() => setCapabilityPending(true)} type="button">직송 변경 검토</button>}</div>
    {!creating && <div className="catalog-status-control"><label className="checkbox-field"><input checked={warehouseReceiptEnabled} disabled={supplier?.status !== 'active' && !warehouseReceiptEnabled} onChange={(event) => setWarehouseReceiptEnabled(event.target.checked)} type="checkbox" />중앙 창고 입고 검색에 표시</label>{supplier && warehouseReceiptEnabled !== supplier.warehouseReceiptEnabled && <button className="secondary-button" disabled={saving} onClick={() => setWarehouseCapabilityPending(true)} type="button">검색 설정 변경 검토</button>}<small>이 설정은 중앙 창고 실사에서 매입처와 취급 상품을 찾는 데만 사용하며, 사용자 실사 권한을 부여하지 않습니다.</small></div>}
    <label>운영 메모<textarea maxLength={2000} onChange={(event) => setNotes(event.target.value)} rows={4} value={notes} /></label>
    {!creating && <><label>변경 사유<input maxLength={500} placeholder="매입처 정보 변경 사유" required value={profileChangeReason} onChange={(event) => setProfileChangeReason(event.target.value)} /></label><div className="catalog-status-control"><label>사용 상태<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="active">사용 중</option><option value="inactive">사용 중지</option></select></label>{supplier && status !== supplier.status && <button className="secondary-button" disabled={saving} onClick={() => setStatusPending(true)} type="button">상태 변경 검토</button>}</div></>}
    {error && <div className="form-error">{error}</div>}
    <div className="form-actions">{creating && <button className="secondary-button" onClick={onCancelCreate} type="button">취소</button>}<button className="primary-button" disabled={saving || (!creating && !profileChangeReason.trim())} type="submit">{saving ? '저장 중…' : creating ? '매입처 등록' : '변경 저장'}</button></div>
  </form><AuditActionDialog busy={saving} confirmLabel={courierDirectEnabled ? '직송 사용' : '직송 중지'} danger={!courierDirectEnabled} description="매입처 직송 기능은 연결된 상품의 직송 적격 설정과 함께 출고 가능 여부를 결정합니다." error={error} onCancel={() => { setCapabilityPending(false); setCourierDirectEnabled(supplier?.courierDirectEnabled ?? false) }} onConfirm={confirmCapability} open={capabilityPending} title={`${supplier?.name ?? '매입처'} 직송 설정`} /><AuditActionDialog busy={saving} confirmLabel={warehouseReceiptEnabled ? '검색에 표시' : '검색에서 숨기기'} danger={!warehouseReceiptEnabled} description="중앙 창고 실사에서 이 매입처와 취급 상품을 찾을 수 있는지 변경합니다. 재고 소유권과 사용자 권한은 바뀌지 않습니다." error={error} onCancel={() => { setWarehouseCapabilityPending(false); setWarehouseReceiptEnabled(supplier?.warehouseReceiptEnabled ?? false) }} onConfirm={confirmWarehouseCapability} open={warehouseCapabilityPending} title={`${supplier?.name ?? '매입처'} 중앙 입고 검색 설정`} /><AuditActionDialog busy={saving} confirmLabel={status === 'active' ? '매입처 다시 사용' : '매입처 사용 중지'} danger={status === 'inactive'} description="사용 중지해도 매입처와 취급 상품, 가격 이력은 보존됩니다." error={error} onCancel={() => { setStatusPending(false); setStatus(supplier?.status ?? 'active') }} onConfirm={confirmStatus} open={statusPending} title={`${supplier?.name ?? '매입처'} 상태 변경`} /></>
}

function SupplierMappingForm({ supplier, products, productLoading, productError, onReload }: { supplier: Supplier; products: Product[]; productLoading: boolean; productError: string | null; onReload: () => Promise<void> }) {
  const { requestContext } = useAuth()
  const families = useApiPagedQuery<ProductFamily>('/api/v1/product-families?active=true')
  const [productId, setProductId] = useState(products[0]?.id ?? '')
  const [familyId, setFamilyId] = useState('')
  const [familyChangeReason, setFamilyChangeReason] = useState('')
  const mapping = supplier.productMappings.find((item) => item.productId === productId)
  const [supplierCode, setSupplierCode] = useState('')
  const [supplierName, setSupplierName] = useState('')
  const [status, setStatus] = useState('active')
  const [courierDirectEnabled, setCourierDirectEnabled] = useState(false)
  const [changeReason, setChangeReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pendingAction, setPendingAction] = useState<'reactivation' | 'courier' | null>(null)

  useEffect(() => {
    if (!productId && products[0]) setProductId(products[0].id)
  }, [productId, products])
  useEffect(() => {
    setSupplierCode(mapping?.supplierProductCode ?? '')
    setSupplierName(mapping?.supplierProductName ?? '')
    setStatus(mapping?.status ?? 'active')
    setCourierDirectEnabled(mapping?.courierDirectEnabled ?? false)
    setChangeReason('')
    setError(null)
  }, [mapping])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!requestContext || !productId) return
    setSaving(true)
    setError(null)
    try {
      if (mapping?.status === 'inactive' && status === 'active') {
        setPendingAction('reactivation')
        return
      }
      if (mapping && courierDirectEnabled !== mapping.courierDirectEnabled) {
        setPendingAction('courier')
        return
      }
      const body: UpsertSupplierProductRequest = {
        supplierProductCode: value(supplierCode), supplierProductName: value(supplierName), courierDirectEnabled, status,
        versionToken: mapping?.versionToken, changeReason: changeReason.trim(),
      }
      if (mapping) {
        await api.put<SupplierProductMappingResponse, UpsertSupplierProductRequest>(`/api/v1/suppliers/${supplier.id}/products/${mapping.id}`, requestContext, body)
      } else {
        const createBody: CreateSupplierProductRequest = { productId, supplierProductCode: value(supplierCode), supplierProductName: value(supplierName), courierDirectEnabled }
        await api.post<SupplierProductMappingResponse, CreateSupplierProductRequest>(`/api/v1/suppliers/${supplier.id}/products`, requestContext, createBody)
      }
      await onReload()
    } catch (caught) {
      setError(message(caught, '취급 상품 연결을 저장하지 못했습니다.'))
    } finally { setSaving(false) }
  }

  const applyFamily = async () => {
    const family = families.data?.find((item) => item.id === familyId)
    if (!requestContext || !family || !familyChangeReason.trim()) return
    setSaving(true)
    setError(null)
    try {
      for (const child of family.children) {
        const existing = supplier.productMappings.find((item) => item.productId === child.productId)
        if (!existing) {
          const createBody: CreateSupplierProductRequest = {
            productId: child.productId,
            supplierProductCode: null,
            supplierProductName: null,
            courierDirectEnabled,
          }
          const created = await api.post<SupplierProductMappingResponse, CreateSupplierProductRequest>(`/api/v1/suppliers/${supplier.id}/products`, requestContext, createBody)
          if (status === 'inactive') {
            const updateBody: UpsertSupplierProductRequest = {
              supplierProductCode: null, supplierProductName: null, courierDirectEnabled, status,
              versionToken: created.data.versionToken, changeReason: familyChangeReason.trim(),
            }
            await api.put<SupplierProductMappingResponse, UpsertSupplierProductRequest>(`/api/v1/suppliers/${supplier.id}/products/${created.data.id}`, requestContext, updateBody)
          }
          continue
        }
        let currentVersion = existing.versionToken
        if (existing.status === 'inactive' && status === 'active') {
          const reasonBody: AuditedSupplierActionRequest = { changeReason: familyChangeReason.trim(), versionToken: currentVersion }
          const reactivated = await api.post<SupplierProductMappingResponse, AuditedSupplierActionRequest>(`/api/v1/suppliers/${supplier.id}/products/${existing.id}/reactivation`, requestContext, reasonBody, { idempotencyKey: crypto.randomUUID() })
          currentVersion = reactivated.data.versionToken ?? currentVersion
        }
        if (existing.courierDirectEnabled !== courierDirectEnabled) {
          const courierBody: ChangeSupplierCapabilityRequest = { enabled: courierDirectEnabled, changeReason: familyChangeReason.trim(), versionToken: currentVersion }
          const changed = await api.put<SupplierProductMappingResponse, ChangeSupplierCapabilityRequest>(`/api/v1/suppliers/${supplier.id}/products/${existing.id}/courier-eligibility`, requestContext, courierBody)
          currentVersion = changed.data.versionToken ?? currentVersion
        }
        const updateBody: UpsertSupplierProductRequest = {
          supplierProductCode: existing.supplierProductCode,
          supplierProductName: existing.supplierProductName,
          courierDirectEnabled,
          status,
          versionToken: currentVersion,
          changeReason: familyChangeReason.trim(),
        }
        await api.put<SupplierProductMappingResponse, UpsertSupplierProductRequest>(`/api/v1/suppliers/${supplier.id}/products/${existing.id}`, requestContext, updateBody)
      }
      setFamilyChangeReason('')
      await onReload()
    } catch (caught) {
      setError(message(caught, '제품군 하위 상품을 일괄 연결하지 못했습니다.'))
    } finally { setSaving(false) }
  }

  const confirmSemanticChange = async (changeReason: string) => {
    if (!requestContext || !mapping || !pendingAction) return
    setSaving(true)
    setError(null)
    try {
      const profileBody: UpsertSupplierProductRequest = {
        supplierProductCode: value(supplierCode), supplierProductName: value(supplierName),
        courierDirectEnabled: mapping.courierDirectEnabled, status: mapping.status,
        versionToken: mapping.versionToken, changeReason,
      }
      const updated = await api.put<SupplierProductMappingResponse, UpsertSupplierProductRequest>(`/api/v1/suppliers/${supplier.id}/products/${mapping.id}`, requestContext, profileBody)
      const versionToken = updated.data.versionToken ?? mapping.versionToken
      if (pendingAction === 'reactivation') {
        const body: AuditedSupplierActionRequest = { changeReason, versionToken }
        await api.post<SupplierProductMappingResponse, AuditedSupplierActionRequest>(`/api/v1/suppliers/${supplier.id}/products/${mapping.id}/reactivation`, requestContext, body, { idempotencyKey: crypto.randomUUID() })
      } else {
        const body: ChangeSupplierCapabilityRequest = { enabled: courierDirectEnabled, changeReason, versionToken }
        await api.put<SupplierProductMappingResponse, ChangeSupplierCapabilityRequest>(`/api/v1/suppliers/${supplier.id}/products/${mapping.id}/courier-eligibility`, requestContext, body)
      }
      setPendingAction(null)
      await onReload()
    } catch (caught) {
      setError(message(caught, '취급 상품 상태를 변경하지 못했습니다.'))
    } finally { setSaving(false) }
  }

  return <><form className="panel compact-form" onSubmit={submit}>
    <div><p className="eyebrow">취급 상품</p><h2>매입처 상품 연결</h2><p>한 상품은 매입처별 코드와 이름을 따로 가질 수 있습니다.</p></div>
    <QueryState error={productError} loading={productLoading} />
    <div className="family-bulk-control"><label>제품군 일괄 선택<select value={familyId} onChange={(event) => setFamilyId(event.target.value)}><option value="">제품군 선택</option>{(families.data ?? []).map((family) => <option key={family.id} value={family.id}>{family.name} · {family.childProductCount}개</option>)}</select></label><label>일괄 변경 사유<input placeholder="감사 로그에 남을 사유" value={familyChangeReason} onChange={(event) => setFamilyChangeReason(event.target.value)} /></label><button className="secondary-button" disabled={saving || !familyId || !familyChangeReason.trim()} onClick={() => void applyFamily()} type="button">현재 상태를 하위 상품에 적용</button><small>매입처 코드와 이름은 제품별 기존 값을 유지하며, 신규 연결은 비워 둡니다.</small></div>
    <label>우리 상품<select required value={productId} onChange={(event) => setProductId(event.target.value)}><option value="">상품 선택</option>{products.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}</select></label>
    <div className="form-row"><label>매입처 상품 코드<input value={supplierCode} onChange={(event) => setSupplierCode(event.target.value)} /></label><label>매입처 상품명<input value={supplierName} onChange={(event) => setSupplierName(event.target.value)} /></label></div>
    {mapping && <label>변경 사유<input maxLength={500} placeholder="취급 상품 변경 사유" required value={changeReason} onChange={(event) => setChangeReason(event.target.value)} /></label>}
    <label className="checkbox-field"><input checked={courierDirectEnabled} disabled={!supplier.courierDirectEnabled} onChange={(event) => setCourierDirectEnabled(event.target.checked)} type="checkbox" />이 상품의 매입처 직송 사용</label>
    {!supplier.courierDirectEnabled && <small className="field-help">매입처 정보에서 직송을 먼저 활성화해야 합니다.</small>}
    <label>연결 상태<select value={status} onChange={(event) => setStatus(event.target.value)}><option value="active">사용 중</option><option value="inactive">사용 중지</option></select></label>
    {error && <div className="form-error">{error}</div>}
    <button className="primary-button" disabled={saving || !productId || Boolean(mapping && !changeReason.trim())} type="submit">{saving ? '저장 중…' : mapping ? '연결 정보 변경' : '취급 상품 연결'}</button>
  </form><AuditActionDialog busy={saving} confirmLabel={pendingAction === 'reactivation' ? '취급 상품 재활성화' : courierDirectEnabled ? '상품 직송 사용' : '상품 직송 중지'} danger={pendingAction === 'courier' && !courierDirectEnabled} description={pendingAction === 'reactivation' ? '중지된 매입처 상품 연결을 다시 입고와 직송에 사용할 수 있게 합니다.' : '상품별 직송 적격은 매입처 전체 직송 기능이 켜진 경우에만 효력이 있습니다.'} error={error} onCancel={() => setPendingAction(null)} onConfirm={confirmSemanticChange} open={pendingAction !== null} title={`${supplier.name} 취급 상품 변경`} /></>
}

function SupplierPriceForm({ supplier, products }: { supplier: Supplier; products: Product[] }) {
  const { requestContext } = useAuth()
  const [mappingId, setMappingId] = useState(supplier.productMappings[0]?.id ?? '')
  const mapping = supplier.productMappings.find((item) => item.id === mappingId)
  const product = products.find((item) => item.id === mapping?.productId)
  const pricesQuery = useApiQuery<SupplierProductPriceResponse[]>(mappingId ? `/api/v1/suppliers/${supplier.id}/products/${mappingId}/prices` : null)
  const [purchaseBaseUnitPrice, setPurchaseBaseUnitPrice] = useState('')
  const [effectiveFrom, setEffectiveFrom] = useState(localToday())
  const [effectiveTo, setEffectiveTo] = useState('')
  const [changeReason, setChangeReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [editingPriceId, setEditingPriceId] = useState<string | null>(null)
  const [futureUnitPrice, setFutureUnitPrice] = useState('')
  const [futureEffectiveFrom, setFutureEffectiveFrom] = useState(localToday())
  const [futureChangeReason, setFutureChangeReason] = useState('')
  const hasCurrentPrice = (pricesQuery.data ?? []).some((price) => (price.effectiveFrom ?? '') <= localToday() && (!price.effectiveTo || price.effectiveTo >= localToday()))
  const currentQuery = useApiQuery<SupplierProductPriceResponse>(hasCurrentPrice && mapping ? `/api/v1/suppliers/${supplier.id}/products/${mapping.id}/prices/current` : null)

  useEffect(() => {
    setMappingId(supplier.productMappings[0]?.id ?? '')
  }, [supplier.id, supplier.productMappings])
  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!requestContext || !mapping) return
    setSaving(true)
    setError(null)
    try {
      const body: CreateSupplierProductPriceRequest = { purchaseBaseUnitPrice: Number(purchaseBaseUnitPrice), effectiveFrom, effectiveTo: effectiveTo || null, changeReason: changeReason.trim() }
      await api.post<SupplierProductPriceResponse, CreateSupplierProductPriceRequest>(`/api/v1/suppliers/${supplier.id}/products/${mapping.id}/prices`, requestContext, body)
      setPurchaseBaseUnitPrice('')
      setEffectiveTo('')
      setChangeReason('')
      await pricesQuery.reload()
    } catch (caught) {
      setError(message(caught, '공급 가격을 저장하지 못했습니다.'))
    } finally { setSaving(false) }
  }

  const updateFuturePrice = async (event: FormEvent) => {
    event.preventDefault()
    if (!requestContext || !mapping || !editingPriceId) return
    setSaving(true)
    setError(null)
    try {
      const body: UpdateFutureSupplierProductPriceRequest = { purchaseBaseUnitPrice: Number(futureUnitPrice), effectiveFrom: futureEffectiveFrom, changeReason: futureChangeReason.trim() }
      await api.put<SupplierProductPriceResponse, UpdateFutureSupplierProductPriceRequest>(`/api/v1/suppliers/${supplier.id}/products/${mapping.id}/prices/${editingPriceId}/future`, requestContext, body)
      setEditingPriceId(null)
      setFutureChangeReason('')
      await Promise.all([pricesQuery.reload(), currentQuery.reload()])
    } catch (caught) {
      setError(message(caught, '예약 매입가를 변경하지 못했습니다.'))
    } finally { setSaving(false) }
  }

  const beginFutureEdit = (price: SupplierProductPriceResponse) => {
    if (!price.id) return
    setEditingPriceId(price.id)
    setFutureUnitPrice(String(price.purchaseBaseUnitPrice ?? 0))
    setFutureEffectiveFrom(price.effectiveFrom ?? localToday())
    setFutureChangeReason('')
  }

  return <div className="catalog-price-stack">
    <form className="panel compact-form price-schedule-form" onSubmit={submit}><div><p className="eyebrow">매입가 일정</p><h2>매입 가격 기간 추가</h2><p>최소 재고단위 1개 기준입니다. 새 시작일 전날로 직전 가격의 종료일이 자동 조정됩니다.</p></div><label>취급 상품<select required value={mappingId} onChange={(event) => setMappingId(event.target.value)}><option value="">상품 선택</option>{supplier.productMappings.filter((item) => item.status === 'active').map((item) => <option key={item.id} value={item.id}>{products.find((productItem) => productItem.id === item.productId)?.name ?? item.supplierProductName ?? '상품 정보 없음'}</option>)}</select></label>{mapping && <><div className="current-price-summary"><span>가격 기준</span><strong>{product?.variants[0]?.baseUnit ?? '최소 재고단위'} 1개</strong></div><label className="price-amount-field">새 매입가<span><input min="0" required type="number" value={purchaseBaseUnitPrice} onChange={(event) => setPurchaseBaseUnitPrice(event.target.value)} /><b>원</b></span></label><fieldset className="price-calendar-card"><legend>적용 기간</legend><div className="price-date-grid"><label><span>시작일 <em>필수</em></span><input required type="date" value={effectiveFrom} onChange={(event) => setEffectiveFrom(event.target.value)} /></label><span aria-hidden="true" className="price-date-arrow">→</span><label><span>종료일 <em>선택</em></span><input min={effectiveFrom} type="date" value={effectiveTo} onChange={(event) => setEffectiveTo(event.target.value)} /></label></div></fieldset><label>변경 사유<textarea maxLength={500} onChange={(event) => setChangeReason(event.target.value)} required rows={3} value={changeReason} /></label>{error && <div className="form-error">{error}</div>}<button className="primary-button" disabled={saving || !changeReason.trim() || Boolean(effectiveTo && effectiveTo < effectiveFrom)} type="submit">{saving ? '저장 중…' : '매입가 일정 저장'}</button></>}</form>
    {mapping && <div className="panel compact-history"><div className="current-price-summary"><span>현재 적용 매입가</span><strong>{currentQuery.data ? `${formatCurrency(currentQuery.data.purchaseBaseUnitPrice ?? 0)} / 최소 단위` : '현재 적용가 없음'}</strong></div><h3>매입가 이력</h3><QueryState correlationId={pricesQuery.correlationId} empty={!pricesQuery.loading && !pricesQuery.error && (pricesQuery.data ?? []).length === 0} emptyTitle="매입가 이력이 없습니다." error={pricesQuery.error ?? currentQuery.error} loading={pricesQuery.loading || currentQuery.loading} onRetry={() => void Promise.all([pricesQuery.reload(), currentQuery.reload()])} />{(pricesQuery.data ?? []).map((price) => <div className="history-row" key={price.id}><div><strong>최소 재고단위당</strong><small>{price.effectiveFrom ? `${formatDate(price.effectiveFrom)}부터` : '적용일 미등록'}</small></div><div><span>{formatCurrency(price.purchaseBaseUnitPrice ?? 0)}</span><StatusBadge status={price.status ?? 'active'} />{(price.effectiveFrom ?? '') > localToday() ? <button className="text-button" onClick={() => beginFutureEdit(price)} type="button">예약 변경</button> : <small className="locked-copy">현재·과거 이력 잠김</small>}</div></div>)}{editingPriceId && <form className="future-price-form" onSubmit={updateFuturePrice}><h4>예약 매입가 변경</h4><div className="form-row"><label>최소 재고단위당 매입가<input min="0" onChange={(event) => setFutureUnitPrice(event.target.value)} required type="number" value={futureUnitPrice} /></label><label>적용일<input min={localToday()} onChange={(event) => setFutureEffectiveFrom(event.target.value)} required type="date" value={futureEffectiveFrom} /></label></div><label>변경 사유<textarea onChange={(event) => setFutureChangeReason(event.target.value)} required rows={3} value={futureChangeReason} /></label><div className="form-actions"><button className="secondary-button" onClick={() => setEditingPriceId(null)} type="button">취소</button><button className="primary-button small" disabled={saving || !futureChangeReason.trim()} type="submit">예약 변경 저장</button></div></form>}</div>}
  </div>
}

function Tab({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return <button aria-selected={active} className={active ? 'active' : ''} onClick={onClick} role="tab" type="button">{label}</button>
}

function value(input: string) {
  return input.trim() || null
}

function message(caught: unknown, fallback: string) {
  return caught instanceof ApiError ? caught.message : fallback
}

function localToday() {
  const now = new Date()
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}
